// The Hisaab agent: turns a family's wedding plan into a live, sourced estimate.
// Every price comes from Olostep at request time. Nothing is hard-coded except the
// quantities the family enters and one clearly labelled buffer.

import { answer, search } from "./olostep.js";
import { toPkr } from "./money.js";

const EVID = { low_source_url: "", high_source_url: "", price_quote: "", price_as_of: "" };
const RANGE = { low_pkr: "", high_pkr: "", what_it_covers: "", ...EVID };
const RULES = " Use only pages that state a price. Ignore social media feeds and articles with no prices. In price_quote, copy the exact words of the price from the page, and give the page URLs for the low and the high figure.";
const year = () => new Date().getFullYear();
const todayStr = () => new Date().toISOString().slice(0, 10);
const tierWords = { simple: "simple / budget", standard: "mid-range", grand: "premium designer" };

// Small in-memory cache so repeat demos don't burn credits (per server instance, 6h).
// Keys are normalised, identical in-flight requests share one call, and empty answers are never cached.
const cache = new Map();
const inflight = new Map();
const TTL = 6 * 3600 * 1000;
const MAX_ENTRIES = 400;
export async function cached(key, fn, worthCaching = () => true) {
  const k = String(key).toLowerCase().replace(/\s+/g, " ").trim();
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < TTL) return { ...hit.value, cached: true, cachedAt: hit.at };
  if (inflight.has(k)) return inflight.get(k);
  const p = (async () => {
    try {
      const value = await fn();
      if (worthCaching(value)) {
        cache.set(k, { at: Date.now(), value });
        if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
      }
      return value;
    } finally {
      inflight.delete(k);
    }
  })();
  inflight.set(k, p);
  return p;
}
const hasJson = (r) => r && r.json && Object.keys(r.json).length > 0;

// Pages that are not price sources: social feeds and video sites.
const JUNK = /(^|\.)(instagram|facebook|tiktok|youtube|youtu|pinterest|twitter|x|reddit)\.(com|be)$/i;
const TRACKING = /^(utm_|srsltid|gclid|fbclid|msclkid|mc_)/i;

/** Keep only real http(s) pages, drop social feeds, strip tracking parameters, dedupe. */
export function cleanSources(urls) {
  const out = [];
  const seen = new Set();
  for (const u of urls || []) {
    try {
      const x = new URL(u);
      if (x.protocol !== "http:" && x.protocol !== "https:") continue;
      if (JUNK.test(x.hostname)) continue;
      for (const k of [...x.searchParams.keys()]) if (TRACKING.test(k)) x.searchParams.delete(k);
      const href = x.href.replace(/\?$/, "");
      if (seen.has(href)) continue;
      seen.add(href);
      out.push(href);
    } catch {}
  }
  return out;
}

/** Build the list of lookups for this plan. Each lookup = one Olostep call. */
export function planLookups(plan) {
  const { city, guests, goldTolas, tier } = plan;
  const functions = Object.entries(guests).filter(([, n]) => n > 0);
  const totalGuests = functions.reduce((s, [, n]) => s + n, 0);
  // Mehndi has its own setup line, so stage decor is priced for the other functions only.
  const decorFns = ["barat", "walima"].filter((f) => guests[f] > 0).length;
  const tw = tierWords[tier] || tierWords.standard;
  const L = [];

  if (totalGuests > 0) {
    L.push({
      id: "catering",
      label: "Hall & catering",
      task: `What is the current per-head price range in PKR for a wedding marquee or banquet hall in ${city}, Pakistan, including a standard wedding menu (one main dish with rice, naan, salad and dessert, as allowed under the one-dish rule), in ${year()}? Use prices advertised by halls, marquees and caterers in ${city}.${RULES}`,
      format: { low_pkr_per_head: "", high_pkr_per_head: "", what_it_covers: "", ...EVID },
      bounds: [500, 15000],
      qty: totalGuests,
      qtyLabel: functions.map(([f, n]) => `${n} at ${f}`).join(", "),
      perUnit: true,
      read: (j) => [toPkr(j.low_pkr_per_head), toPkr(j.high_pkr_per_head)],
    });
  }
  if (decorFns > 0) {
    L.push({
      id: "decor",
      label: "Stage & venue decor",
      task: `What is the current price range in PKR for a ${tw} wedding stage and venue decor package (stage, backdrop, flowers and lighting) for ONE function in ${city}, Pakistan, in ${year()}? Do not include a wedding planner's management fee, and do not include a mehndi setup. Use prices from decorators in ${city}.${RULES}`,
      format: RANGE,
      bounds: [30000, 2500000],
      qty: decorFns,
      qtyLabel: `${decorFns} function${decorFns > 1 ? "s" : ""}, mehndi decor is separate`,
      perUnit: true,
      read: rangeOf,
    });
  }
  if (totalGuests > 0) {
    L.push({
      id: "photo",
      label: "Photography & video",
      task: `What is the current price range in PKR for a ${tw} wedding photography and videography package covering ${functions.length} event(s) in ${city}, Pakistan, in ${year()}? Use prices from photographers' websites and listings.${RULES}`,
      format: RANGE,
      bounds: [30000, 1500000],
      qty: 1,
      qtyLabel: `${functions.length} event package`,
      read: rangeOf,
    });
  }
  if (guests.mehndi > 0) {
    L.push({
      id: "mehndi",
      label: "Mehndi setup & dhol",
      task: `What is the current price range in PKR for a ${tw} mehndi night setup in ${city}, Pakistan (mehndi decor, swings/props, and a dhol player), in ${year()}?${RULES}`,
      format: RANGE,
      bounds: [10000, 1200000],
      qty: 1,
      qtyLabel: "1 night",
      read: rangeOf,
    });
  }
  if (guests.barat > 0) {
    L.push({
      id: "bridal",
      label: "Bridal dress",
      task: `What is the current price range in PKR for a ${tw} bridal (barat) lehenga or gharara in Pakistan in ${year()}? Use prices listed on Pakistani designer and boutique websites.${RULES}`,
      format: RANGE,
      bounds: [15000, 3500000],
      qty: 1,
      qtyLabel: "1 outfit",
      read: rangeOf,
    });
    L.push({
      id: "groom",
      label: "Groom's sherwani",
      task: `What is the current price range in PKR for a ${tw} groom's wedding sherwani (the full outfit) in Pakistan in ${year()}? Do not use prices for kulla, turban, shawl or accessories alone. Use prices listed on Pakistani menswear and designer websites.${RULES}`,
      format: RANGE,
      bounds: [8000, 900000],
      qty: 1,
      qtyLabel: "1 outfit",
      read: rangeOf,
    });
    L.push({
      id: "makeup",
      label: "Bridal makeup",
      task: `What is the current price range in PKR for a ${tw} bridal makeup package (barat look) at salons in ${city}, Pakistan, in ${year()}? Use prices listed by salons in ${city}.${RULES}`,
      format: RANGE,
      bounds: [5000, 600000],
      qty: 1,
      qtyLabel: "barat look only",
      read: rangeOf,
    });
  }
  if (goldTolas > 0) {
    L.push({
      id: "gold",
      label: "Gold jewellery (22k)",
      // The date is part of the question so a cached rate never crosses midnight.
      task: `What is today's (${todayStr()}) gold rate in Pakistan in PKR per tola, for 24 karat and 22 karat, as published by Pakistani bullion/sarafa rate websites today?${RULES}`,
      format: { rate_24k_per_tola: "", rate_22k_per_tola: "", date_of_rate: "", ...EVID },
      bounds: [100000, 2000000],
      qty: goldTolas,
      qtyLabel: `${goldTolas} ${goldTolas === 1 ? "tola" : "tolas"}, before making charges`,
      perUnit: true,
      read: (j) => {
        const r22 = toPkr(j.rate_22k_per_tola) || (toPkr(j.rate_24k_per_tola) ? Math.round(toPkr(j.rate_24k_per_tola) * 0.916) : null);
        return [r22, r22];
      },
      noteOf: (j) => (j.date_of_rate ? `Rate dated ${j.date_of_rate}` : ""),
    });
  }
  return L;
}

function rangeOf(j) {
  let lo = toPkr(j.low_pkr);
  let hi = toPkr(j.high_pkr);
  if (lo && !hi) hi = lo;
  if (hi && !lo) lo = hi;
  if (lo && hi && lo > hi) [lo, hi] = [hi, lo];
  return [lo, hi];
}

const text = (v, n) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Run one lookup against Olostep and turn it into a priced line. */
export async function runLookup(lk) {
  const res = await cached(lk.task, () => answer(lk.task, lk.format), hasJson);
  const j = res.json || {};
  const [lo, hi] = lk.read(j);
  const [min, max] = lk.bounds || [1, Infinity];
  const sane = lo && hi && lo >= min && hi <= max && hi / lo <= 25;
  if (!sane) {
    const why = lo && hi ? "The price found looked unrealistic, so Hisaab left it out." : "Couldn't find a reliable price this time.";
    return { id: lk.id, label: lk.label, status: "unpriced", sources: cleanSources(res.sources).slice(0, 3), note: why };
  }
  // Put the pages the agent says it took the low and high figures from first, then the rest.
  const cited = cleanSources([j.low_source_url, j.high_source_url]);
  const sources = [...cited, ...cleanSources(res.sources).filter((u) => !cited.includes(u))].slice(0, 4);
  return {
    id: lk.id,
    label: lk.label,
    status: "priced",
    qty: lk.qty,
    qtyLabel: lk.qtyLabel,
    unitLow: lo,
    unitHigh: hi,
    perUnit: !!lk.perUnit,
    low: lo * lk.qty,
    high: hi * lk.qty,
    covers: text(j.what_it_covers, 220),
    quote: text(j.price_quote, 200),
    asOf: text(j.price_as_of, 40),
    note: lk.noteOf ? lk.noteOf(j) : "",
    sources,
    cited: cited.length,
    cached: !!res.cached,
    cachedAt: res.cachedAt || null,
  };
}

/** Find real venues in the city so the family has somewhere to call. */
export async function findVenues(city) {
  const res = await cached(`venues:${city}`, () => search(`wedding marquee banquet hall per head price ${city} Pakistan`, 12), (r) => r?.links?.length > 0);
  const GUIDE = /\b(best|top\s*\d*|guide|how to|tips|list of|cost of|prices? in|rates? in|\d+ (best|top))\b/i;
  const seen = new Set();
  const out = [];
  for (const l of res.links.filter((l) => l.url)) {
    const [url] = cleanSources([l.url]);
    if (!url) continue;
    let h = "";
    try { h = new URL(url).hostname.replace(/^www\./, ""); } catch { continue; }
    if (seen.has(h) || GUIDE.test(l.title || "")) continue;
    seen.add(h);
    out.push({ ...l, url });
  }
  return out.slice(0, 6);
}
