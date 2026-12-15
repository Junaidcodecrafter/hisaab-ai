// POST /api/estimate  -> streams NDJSON events while the agent works:
//   {type:"start", mode, lookups:[{id,label}]}
//   {type:"step", id, status:"running"|"done"|"failed", line?, error?}
//   {type:"venues", links:[...]}
//   {type:"done"}

import { planLookups, runLookup, findVenues } from "../../../lib/agent.js";
import { sampleLine } from "../../../lib/sample.js";
import { canonicalCity } from "../../../lib/cities.js";
import { guard } from "../../../lib/guard.js";
import { hasOlostepKey } from "../../../lib/olostep.js";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const clampInt = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));
// Gold keeps halves: 2.5 tolas stays 2.5.
const clampTola = (n) => Math.max(0, Math.min(100, Math.round((Number(n) || 0) * 2) / 2));

export async function POST(req) {
  const body = (await req.json().catch(() => null)) || {};
  if (typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Bad request." }, { status: 400 });

  const city = canonicalCity(body.city);
  if (!city) {
    return Response.json({ error: "Hisaab doesn't price that city yet. Pick one from the list, such as Lahore, Karachi or Islamabad." }, { status: 400 });
  }
  const production = process.env.NODE_ENV === "production";
  if (!hasOlostepKey() && production) {
    return Response.json({ error: "Live prices are not configured on this server: OLOSTEP_API_KEY is missing." }, { status: 503 });
  }
  const live = hasOlostepKey() && !(body.sample === true && !production);
  if (live) {
    const blocked = guard(req, "estimate");
    if (blocked) return blocked;
  }

  const g = body.guests && typeof body.guests === "object" ? body.guests : {};
  const plan = {
    city,
    guests: { mehndi: clampInt(g.mehndi, 0, 3000), barat: clampInt(g.barat, 0, 3000), walima: clampInt(g.walima, 0, 3000) },
    goldTolas: clampTola(body.goldTolas),
    tier: ["simple", "standard", "grand"].includes(body.tier) ? body.tier : "standard",
  };
  if (plan.guests.mehndi + plan.guests.barat + plan.guests.walima + plan.goldTolas === 0) {
    return Response.json({ error: "Add at least one function with guests, or some gold, to price." }, { status: 400 });
  }
  const lookups = planLookups(plan);
  const enc = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (o) => {
        if (closed) return;
        try { controller.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch { closed = true; }
      };
      req.signal?.addEventListener("abort", () => { closed = true; });
      send({ type: "start", mode: live ? "live" : "sample", plan, lookups: lookups.map(({ id, label }) => ({ id, label })) });

      const jobs = lookups.map(async (lk, i) => {
        const t0 = Date.now();
        send({ type: "step", id: lk.id, status: "running", endpoint: "/v1/answers", query: lk.task });
        try {
          const line = live ? await runLookup(lk) : await delay(700 + i * 520, () => sampleLine(lk));
          send({ type: "step", id: lk.id, status: "done", line, ms: Date.now() - t0 });
        } catch (e) {
          console.error("[estimate] lookup failed", lk.id, e?.message);
          send({ type: "step", id: lk.id, status: "failed", error: "This price couldn't be fetched just now.", ms: Date.now() - t0 });
        }
      });

      const venues = (async () => {
        if (!live) return;
        const t0 = Date.now();
        send({ type: "search", status: "running", endpoint: "/v1/searches", query: `wedding halls with per-head prices in ${plan.city}` });
        try {
          const links = await findVenues(plan.city);
          send({ type: "search", status: "done", count: links.length, ms: Date.now() - t0 });
          send({ type: "venues", links });
        } catch {
          send({ type: "search", status: "failed", ms: Date.now() - t0 });
          /* venues are a bonus; the estimate stands without them */
        }
      })();

      await Promise.all([...jobs, venues]);
      send({ type: "done" });
      try { controller.close(); } catch {}
    },
    cancel() { closed = true; },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function delay(ms, fn) {
  return new Promise((r) => setTimeout(() => r(fn()), ms));
}
