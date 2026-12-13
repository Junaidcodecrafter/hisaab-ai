// Thin wrapper around the Olostep REST API (https://docs.olostep.com).
// Hisaab uses two endpoints:
//   POST /v1/answers  -> researches a question on the live web, returns JSON shaped by `json_format` + source URLs
//   POST /v1/searches -> live web search, returns ranked links (optionally with page content)

const BASE = "https://api.olostep.com/v1";

async function call(path, body, { timeoutMs = 45000 } = {}) {
  const key = process.env.OLOSTEP_API_KEY;
  if (!key) throw new Error("OLOSTEP_API_KEY is not set");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      console.error(`[olostep] ${path} returned ${res.status}: ${text.slice(0, 300)}`);
      throw new Error(res.status === 402 || res.status === 401 ? "the data service rejected our credentials" : res.status === 429 ? "the data service is busy" : "the data service had a problem");
    }
    return JSON.parse(text);
  } catch (e) {
    if (e?.name === "AbortError") throw new Error("the data service took too long");
    throw e;
  } finally {
    clearTimeout(t);
  }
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
