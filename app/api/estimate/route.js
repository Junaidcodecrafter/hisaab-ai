// POST /api/estimate  -> streams NDJSON events while the agent works:
//   {type:"start", mode, lookups:[{id,label}]}
//   {type:"step", id, status:"running"|"done"|"failed", line?, error?}
//   {type:"venues", links:[...]}
//   {type:"done"}

import { planLookups, runLookup, findVenues } from "../../../lib/agent.js";
import { sampleLine } from "../../../lib/sample.js";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(n) || 0)));

export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const plan = {
    city: String(body.city || "Lahore").replace(/[^\p{L}\s.-]/gu, "").slice(0, 40) || "Lahore",
    guests: {
      mehndi: clamp(body.guests?.mehndi, 0, 3000),
      barat: clamp(body.guests?.barat, 0, 3000),
      walima: clamp(body.guests?.walima, 0, 3000),
    },
    goldTolas: clamp(body.goldTolas, 0, 100),
    tier: ["simple", "standard", "grand"].includes(body.tier) ? body.tier : "standard",
  };
  if (!process.env.OLOSTEP_API_KEY && process.env.NODE_ENV === "production") {
    return Response.json(
      { error: "Live prices are not configured on this server: OLOSTEP_API_KEY is missing." },
      { status: 503 }
    );
  }
  const live = !!process.env.OLOSTEP_API_KEY && !body.sample;
  const lookups = planLookups(plan);
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (o) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      send({ type: "start", mode: live ? "live" : "sample", plan, lookups: lookups.map(({ id, label }) => ({ id, label })) });

      const jobs = lookups.map(async (lk, i) => {
        const t0 = Date.now();
        send({ type: "step", id: lk.id, status: "running", endpoint: "/v1/answers", query: lk.task });
        try {
          const line = live ? await runLookup(lk) : await delay(700 + i * 520, () => sampleLine(lk));
          send({ type: "step", id: lk.id, status: "done", line, ms: Date.now() - t0 });
        } catch (e) {
          send({ type: "step", id: lk.id, status: "failed", error: String(e.message || e).slice(0, 160), ms: Date.now() - t0 });
        }
      });

      const venues = (async () => {
        if (!live || plan.guests.mehndi + plan.guests.barat + plan.guests.walima === 0) return;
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
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function delay(ms, fn) {
  return new Promise((r) => setTimeout(() => r(fn()), ms));
}
