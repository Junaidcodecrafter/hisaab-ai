// Thin wrapper around the Olostep REST API (https://docs.olostep.com).
// Hisaab uses two endpoints:
//   POST /v1/answers  -> researches a question on the live web, returns JSON shaped by `json_format` + source URLs
//   POST /v1/searches -> live web search, returns ranked links (optionally with page content)
//
// Multiple keys: set OLOSTEP_API_KEY, OLOSTEP_API_KEY_2, OLOSTEP_API_KEY_3, ... in the
// environment (Vercel project settings, never in GitHub). Before spending, Hisaab asks
// Olostep for each key's credit balance (GET /user/credits/info, free) and uses the first
// key with at least OLOSTEP_MIN_CREDITS credits left (default 100). If a key still runs
// out mid-request (401/402/429), the request is retried once on the next key.

const BASE = "https://api.olostep.com/v1";
const CREDITS_URL = "https://api.olostep.com/user/credits/info";
const BALANCE_TTL = 5 * 60 * 1000; // re-check a key's balance at most every 5 minutes

/** All configured keys, in order, duplicates removed. */
export function olostepKeys(env = process.env) {
  const raw = [
    ...(env.OLOSTEP_API_KEYS || "").split(","),
    env.OLOSTEP_API_KEY,
    env.OLOSTEP_API_KEY_2,
    env.OLOSTEP_API_KEY_3,
    env.OLOSTEP_API_KEY_4,
    env.OLOSTEP_API_KEY_5,
  ];
  return [...new Set(raw.map((k) => String(k || "").trim()).filter(Boolean))];
}

export function hasOlostepKey() {
  return olostepKeys().length > 0;
}

const minCredits = () => {
  const n = Number(process.env.OLOSTEP_MIN_CREDITS);
  return Number.isFinite(n) && n >= 0 ? n : 100;
};

const BALANCE_FIELDS = ["available_credits", "credits_remaining", "remaining_credits", "credit_balance", "total_credits", "balance", "credits"];

/** Pull a credit balance out of the credits/info response, whatever exact shape it uses.
 *  Returns a number, or null if no balance could be found. */
export function parseCreditBalance(data) {
  if (!data || typeof data !== "object") return null;
  if (data.usage_enabled === false || data.can_use === false || data.is_usage_enabled === false) return 0;
  for (const f of BALANCE_FIELDS) {
    const v = data[f];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  }
  // Credit "lots": sum what is left in each lot.
  for (const f of ["lots", "credit_lots", "creditLots"]) {
    if (Array.isArray(data[f]) && data[f].length) {
      let sum = 0, seen = false;
      for (const lot of data[f]) {
        const v = lot?.remaining_amount ?? lot?.remaining ?? lot?.credits_remaining ?? lot?.credits ?? lot?.amount;
        if (typeof v === "number" && Number.isFinite(v)) { sum += v; seen = true; }
      }
      if (seen) return sum;
    }
  }
  // One level of nesting, e.g. { data: {...} } or { result: {...} } or { team: {...} }.
  for (const v of Object.values(data)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const n = parseCreditBalance(v);
      if (n !== null) return n;
    }
  }
  return null;
}

/** Index of the first key with at least `min` credits; unknown balance (null) counts as usable.
 *  If every key is below the minimum, returns the key with the most credits left. */
export function pickKeyIndex(balances, min) {
  for (let i = 0; i < balances.length; i++) {
    if (balances[i] === null || balances[i] >= min) return i;
  }
  let best = 0;
  for (let i = 1; i < balances.length; i++) if ((balances[i] ?? -1) > (balances[best] ?? -1)) best = i;
  return best;
}

const balanceCache = new Map(); // key -> { at, balance }
const balanceInflight = new Map(); // key -> Promise<balance|null>

async function balanceOf(key) {
  const hit = balanceCache.get(key);
  if (hit && Date.now() - hit.at < BALANCE_TTL) return hit.balance;
  if (balanceInflight.has(key)) return balanceInflight.get(key);
  const p = (async () => {
    let balance = null;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch(CREDITS_URL, { headers: { Authorization: `Bearer ${key}` }, signal: ctrl.signal });
        if (res.ok) balance = parseCreditBalance(await res.json().catch(() => null));
      } finally {
        clearTimeout(t);
      }
    } catch {
      balance = null; // balance check must never block a real request
    }
    balanceCache.set(key, { at: Date.now(), balance });
    balanceInflight.delete(key);
    return balance;
  })();
  balanceInflight.set(key, p);
  return p;
}

/** Keys in the order they should be tried: first key with enough credits, then the rest. */
async function orderedKeys() {
  const keys = olostepKeys();
  if (keys.length <= 1) return keys;
  const min = minCredits();
  const balances = [];
  for (const k of keys) {
    balances.push(await balanceOf(k));
    // Stop checking once a usable key is found; later keys are only fallbacks.
    if (balances[balances.length - 1] === null || balances[balances.length - 1] >= min) break;
  }
  const start = pickKeyIndex(balances, min);
  if (start > 0) console.log(`[olostep] key 1..${start} below ${min} credits, switching to key ${start + 1}`);
  return [...keys.slice(start), ...keys.slice(0, start)];
}

async function call(path, body, { timeoutMs = 45000 } = {}) {
  const keys = await orderedKeys();
  if (!keys.length) throw new Error("OLOSTEP_API_KEY is not set");
  let lastError = null;
  for (let i = 0; i < keys.length; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${BASE}${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${keys[i]}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const text = await res.text();
      if (res.ok) return JSON.parse(text);
      console.error(`[olostep] ${path} returned ${res.status} (key ${i + 1} of ${keys.length}): ${text.slice(0, 300)}`);
      // Out of credits / bad key / throttled: mark this key empty and try the next one.
      if ([401, 402, 429].includes(res.status) && i < keys.length - 1) {
        balanceCache.set(keys[i], { at: Date.now(), balance: 0 });
        lastError = new Error("the data service rejected our credentials");
        continue;
      }
      throw new Error(res.status === 402 || res.status === 401 ? "the data service rejected our credentials" : res.status === 429 ? "the data service is busy" : "the data service had a problem");
    } catch (e) {
      if (e?.name === "AbortError") throw new Error("the data service took too long");
      throw e;
    } finally {
      clearTimeout(t);
    }
  }
  throw lastError || new Error("the data service had a problem");
}

/** Ask Olostep to research a question and return structured JSON + sources. */
export async function answer(task, jsonFormat) {
  const data = await call("/answers", { task, json_format: jsonFormat });
  const r = data.result || {};
  let json = {};
  try {
    json = typeof r.json_content === "string" ? JSON.parse(r.json_content) : r.json_content || {};
  } catch {
    json = {};
  }
  return { id: data.id, json, sources: Array.isArray(r.sources) ? r.sources : [] };
}

/** Live web search. Returns [{url,title,description}]. */
export async function search(query, limit = 8) {
  const data = await call("/searches", { query, limit, fast_mode: true });
  const links = (data.result && data.result.links) || [];
  return { id: data.id, links: links.map((l) => ({ url: l.url, title: l.title, description: l.description })) };
}
