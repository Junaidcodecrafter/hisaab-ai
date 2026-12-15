// Finds wedding halls in a city with their advertised per-head prices, capacity and phone,
// using one Olostep Answers call. Everything returned comes from the venue's own public listing.

import { answer, hasOlostepKey } from "../../../lib/olostep.js";
import { toPkr } from "../../../lib/money.js";
import { cached, cleanSources } from "../../../lib/agent.js";
import { canonicalCity } from "../../../lib/cities.js";
import { guard } from "../../../lib/guard.js";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const year = () => new Date().getFullYear();

function phoneOf(raw) {
  const m = String(raw || "").match(/(?:\+?92|0)[\d\s().-]{8,14}\d/);
  if (!m) return null;
  let d = m[0].replace(/\D/g, "");
  if (d.startsWith("92")) d = d.slice(2);
  else if (d.startsWith("0")) d = d.slice(1);
  if (d.length < 9 || d.length > 10) return null;
  const mobile = d.startsWith("3") && d.length === 10;
  return { display: `0${d}`, e164: `92${d}`, mobile };
}

function urlOf(u) {
  try {
    const x = new URL(u);
    return x.protocol === "http:" || x.protocol === "https:" ? x.href : null;
  } catch {
    return null;
  }
}

function perHead(v) {
  const n = toPkr(v);
  return n && n >= 500 && n <= 25000 ? n : null;
}

export async function POST(req) {
  if (!hasOlostepKey()) {
    return Response.json({ error: "Live prices are not configured on this server: OLOSTEP_API_KEY is missing." }, { status: 503 });
  }
  const body = (await req.json().catch(() => null)) || {};
  const city = canonicalCity(typeof body === "object" ? body.city : "");
  if (!city) return Response.json({ error: "Hisaab doesn't cover that city yet." }, { status: 400 });
  const blocked = guard(req, "halls");
  if (blocked) return blocked;

  const task = `List 8 wedding marquees, banquet halls or wedding venues in ${city}, Pakistan that publish their per-head menu price in ${year()}. For each give the venue name, area, the per-head price range in PKR, guest capacity, a contact phone number exactly as the venue publishes it, and the page URL where you found it. Include some budget-friendly venues as well as premium ones. Put anything that changes the price in conditions, such as tax not included, lunch only, weekday only or a minimum guest count. Only include details the venue itself publishes.`;
  const format = {
    halls: [{ name: "", area: "", per_head_low_pkr: "", per_head_high_pkr: "", capacity: "", phone: "", conditions: "", source_url: "" }],
  };

  try {
    const res = await cached(`halls2:${city}`, () => answer(task, format), (r) => Array.isArray(r?.json?.halls) && r.json.halls.length > 0);
    const raw = Array.isArray(res.json?.halls) ? res.json.halls : [];
    const seen = new Set();
    const halls = [];
    for (const h of raw) {
      const name = String(h?.name || "").trim().slice(0, 80);
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      let lo = perHead(h.per_head_low_pkr);
      let hi = perHead(h.per_head_high_pkr);
      if (lo && !hi) hi = lo;
      if (hi && !lo) lo = hi;
      if (lo && hi && lo > hi) [lo, hi] = [hi, lo];
      const nums = (String(h.capacity || "").replace(/,/g, "").match(/\d+/g) || []).map(Number);
      const cap = nums.length ? Math.max(...nums) : NaN;
      halls.push({
        name,
        area: String(h.area || "").trim().slice(0, 60),
        low: lo,
        high: hi,
        capacity: cap >= 20 && cap <= 5000 ? cap : null,
        phone: phoneOf(h.phone),
        url: cleanSources([urlOf(h.source_url)].filter(Boolean))[0] || null,
        conditions: String(h.conditions || "").replace(/\s+/g, " ").trim().slice(0, 120),
      });
    }
    return Response.json({ city, halls: halls.slice(0, 10), cached: !!res.cached, cachedAt: res.cachedAt || null });
  } catch (e) {
    console.error("[halls] failed", e?.message);
    return Response.json({ error: "Couldn't load halls just now. Please try again in a minute." }, { status: 502 });
  }
}
