// Protects the paid Olostep endpoints: per-IP rate limits, a daily cap, and a same-origin check.
// State lives in memory, so on serverless hosting each instance counts separately. That is still a real
// brake on a casual script, but add a shared store (e.g. Upstash/Vercel KV) before serving heavy traffic.

const hits = new Map(); // key -> [timestamps]
const day = { date: "", n: {} };

const LIMITS = {
  estimate: { perHour: Number(process.env.HISAAB_ESTIMATES_PER_HOUR || 8), perDay: Number(process.env.HISAAB_ESTIMATES_PER_DAY || 400) },
  halls: { perHour: Number(process.env.HISAAB_HALLS_PER_HOUR || 12), perDay: Number(process.env.HISAAB_HALLS_PER_DAY || 300) },
};

function ipOf(req) {
  const xf = req.headers.get("x-forwarded-for") || "";
  return xf.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}

/** Returns null if the request may proceed, or a Response to send back. */
export function guard(req, kind) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin) {
    try {
      if (new URL(origin).host !== host) return Response.json({ error: "Not allowed from this origin." }, { status: 403 });
    } catch {
      return Response.json({ error: "Not allowed from this origin." }, { status: 403 });
    }
  }
  const lim = LIMITS[kind];
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  if (day.date !== today) { day.date = today; day.n = {}; }
  if ((day.n[kind] || 0) >= lim.perDay) {
    return Response.json({ error: "Hisaab has reached its daily limit of live lookups. Please try again tomorrow." }, { status: 429 });
  }
  const key = `${kind}:${ipOf(req)}`;
  const recent = (hits.get(key) || []).filter((t) => now - t < 3600e3);
  if (recent.length >= lim.perHour) {
    const wait = Math.ceil((3600e3 - (now - recent[0])) / 60e3);
    return Response.json({ error: `You've run the maximum for this hour. Try again in about ${wait} minute${wait === 1 ? "" : "s"}.` }, { status: 429, headers: { "Retry-After": String(wait * 60) } });
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const k of hits.keys()) { hits.delete(k); if (hits.size < 4000) break; }
  day.n[kind] = (day.n[kind] || 0) + 1;
  return null;
}
