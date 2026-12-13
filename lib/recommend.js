// Turns the priced lines of an estimate into a plan that fits a budget.
// Pure arithmetic on numbers Olostep already returned. Nothing is looked up or invented here,
// except the 8% extras buffer, which the estimate itself labels as a rule of thumb.

import { toPkr, plural } from "./money.js";

const BUFFER = 0.08;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const rs = (n) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;
const ceil10 = (n) => Math.ceil(n / 10) * 10;

const pickOf = (l, t) => (t === "simple" ? l.low : t === "grand" ? l.high : Math.round((l.low + l.high) / 2));
const unitOf = (l, t) => (t === "simple" ? l.unitLow : t === "grand" ? l.unitHigh : Math.round((l.unitLow + l.unitHigh) / 2));

/** "40 lakh", "4000000", "1.2 crore", "Rs 40" or "40" (a bare number under 1,000 means lakh, as people say it).
 *  Returns null for anything ambiguous, such as "1500", so the caller can ask. */
export function parseBudget(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  const n = toPkr(t);
  if (!n) return null;
  const hasUnit = /[a-z]/i.test(t.replace(/\b(rs|pkr)\b\.?/gi, ""));
  if (!hasUnit && n < 1000) return n * 1e5;
  if (!hasUnit && n < 100000) return null;
  return n;
}

export function recommend({ lines, tier, budget }) {
  const by = Object.fromEntries(lines.map((l) => [l.id, l]));
  const cat = by.catering;
  const mehndiGuests = Number((cat?.qtyLabel || "").match(/(\d+) at mehndi/)?.[1] || 0);

  // Total cost of the plan under a given set of choices.
  const totalOf = (s) => {
    let sum = 0;
    for (const l of lines) {
      let v;
      if (l.id === "catering") v = unitOf(l, s.tier) * Math.max(0, l.qty - s.guestCut - (s.mehndiHome ? mehndiGuests : 0));
      else if (l.id === "decor") v = unitOf(l, s.tier) * Math.max(1, l.qty - (s.sharedDecor ? 1 : 0));
      else if (l.id === "gold") v = unitOf(l, s.tier) * Math.max(0, l.qty - s.goldCut);
      else if (l.id === "photo") v = s.photoLow ? l.low : pickOf(l, s.tier);
      else if (["bridal", "groom", "makeup"].includes(l.id)) v = s.outfitsLow ? l.low : pickOf(l, s.tier);
      else v = pickOf(l, s.tier);
      sum += v;
    }
    return Math.round(sum * (1 + BUFFER));
  };

  const base = { tier, guestCut: 0, mehndiHome: false, sharedDecor: false, outfitsLow: false, photoLow: false, goldCut: 0 };
  const total = totalOf(base);
  const gap = budget ? total - budget : null;
  const perHead = cat ? unitOf(cat, tier) * (1 + BUFFER) : 0;
  const goldRate = by.gold ? unitOf(by.gold, tier) * (1 + BUFFER) : 0;
  const totalGuests = cat?.qty || 0;

  /* ---- Individual options, each sized to the gap when there is one ---- */
  const tips = [];
  const add = (t) => t.saves > 0 && tips.push(t);
  const lower = tier === "grand" ? "standard" : tier === "standard" ? "simple" : null;
  if (lower) add({ id: "tier", title: `Switch to ${cap(lower)} style`, detail: `Uses the ${lower === "simple" ? "low" : "middle"} end of every price range instead of the ${tier === "grand" ? "high" : "middle"} end.`, saves: total - totalOf({ ...base, tier: lower }) });
  if (cat && totalGuests >= 50) {
    const maxCut = ceil10(totalGuests * 0.4);
    const cut = gap > 0 ? Math.min(maxCut, Math.max(10, ceil10(gap / perHead))) : Math.max(10, ceil10(totalGuests * 0.1));
    add({ id: "guests", title: `Invite ${cut} fewer ${cut === 1 ? "guest" : "guests"}`, detail: `Hall and catering cost about ${rs(perHead)} per head here, so each guest trimmed saves that much (includes the 8% extras).`, saves: total - totalOf({ ...base, guestCut: cut }) });
  }
  if (mehndiGuests) add({ id: "mehndi", title: "Host the mehndi at home", detail: `Skips hall catering for ${plural(mehndiGuests, "mehndi guest")}. Home food still costs something, so treat this as the most you could save.`, saves: total - totalOf({ ...base, mehndiHome: true }), upTo: true });
  if (by.decor?.qty > 1) add({ id: "decor", title: "Share one decor setup", detail: "Reuse the barat stage and flowers for the walima instead of paying for a second decor package.", saves: total - totalOf({ ...base, sharedDecor: true }), upTo: true });
  if (tier !== "simple") {
    add({ id: "outfits", title: "Pick dress, sherwani and makeup from the lower end", detail: "Same items, priced at the low end of what the web shows for each.", saves: total - totalOf({ ...base, outfitsLow: true }) });
    add({ id: "photo", title: "Book a smaller photo and video package", detail: "Take the lowest advertised package instead of the middle or top one.", saves: total - totalOf({ ...base, photoLow: true }) });
  }
  if (by.gold?.qty >= 1) {
    const k = gap > 0 ? Math.min(Math.max(1, Math.floor(by.gold.qty / 2)), Math.max(1, Math.ceil(gap / goldRate))) : 1;
    add({ id: "gold", title: `Trim ${plural(k, "tola")} of gold`, detail: `About ${rs(goldRate)} a tola at today's 22k rate, plus the 8% extras. Making charges are not included.`, saves: total - totalOf({ ...base, goldCut: k }) });
  }
  tips.sort((a, b) => b.saves - a.saves);
  // Two options that save the same amount are the same advice (e.g. a tier switch when only outfits are priced).
  const uniq = [];
  for (const t of tips) if (!uniq.some((u) => Math.abs(u.saves - t.saves) < 2)) uniq.push(t);
  tips.length = 0;
  tips.push(...uniq);

  /* ---- A combined plan that reaches the budget, gentlest cuts first ---- */
  let plan = null;
  if (gap > 0) {
    // Each candidate step is a patch on the choices. `fit` steps are sized to just reach the budget.
    const catalog = {
      outfits: () => tier !== "simple" && { title: "Pick dress, sherwani and makeup from the lower end", detail: "Same items, priced at the low end of what the web shows for each.", patch: () => ({ outfitsLow: true }) },
      photo: () => tier !== "simple" && { title: "Book a smaller photo and video package", detail: "The lowest advertised package for your city.", patch: () => ({ photoLow: true }) },
      decor: () => by.decor?.qty > 1 && { title: "Share one decor setup", detail: "Reuse the barat stage and flowers for the walima.", patch: () => ({ sharedDecor: true }) },
      gold: () => by.gold?.qty >= 2 && { title: (k) => `Trim ${plural(k, "tola")} of gold`, detail: `About ${rs(goldRate)} a tola, plus the 8% extras. Making charges are not included.`, fit: { field: "goldCut", max: Math.floor(by.gold.qty / 2), step: 1 } },
      mehndi: () => mehndiGuests > 0 && { title: "Host the mehndi at home", detail: `No hall catering for ${plural(mehndiGuests, "guest")}. Home food still costs something, so this is the most it could save.`, patch: () => ({ mehndiHome: true }) },
      style1: (st) => st.tier !== "simple" && (() => { const n = st.tier === "grand" ? "standard" : "simple"; return { title: `Switch to ${cap(n)} style`, detail: `Uses the ${n === "simple" ? "low" : "middle"} end of every remaining price range.`, patch: () => ({ tier: n }) }; })(),
      guests: () => cat && totalGuests >= 50 && { title: (k) => `Invite ${k} fewer ${k === 1 ? "guest" : "guests"}`, detail: `About ${rs(perHead)} per head saved on hall and catering.`, fit: { field: "guestCut", max: ceil10(totalGuests * 0.4), step: 10 } },
    };
    const orders = [
      ["outfits", "photo", "decor", "gold", "mehndi", "style1", "style1", "guests"],
      ["outfits", "photo", "decor", "gold", "mehndi", "guests", "style1", "style1"],
    ];
    const build = (order) => {
      let st = { ...base };
      const picked = [];
      let now = total;
      for (const key of order) {
        if (now <= budget) break;
        const c = catalog[key](st);
        if (!c) continue;
        let patch;
        if (c.fit) {
          let k = c.fit.step;
          for (; k < c.fit.max; k += c.fit.step) if (totalOf({ ...st, [c.fit.field]: k }) <= budget) break;
          k = Math.min(k, c.fit.max);
          if (k <= (st[c.fit.field] || 0)) continue;
          patch = { [c.fit.field]: k };
          c.title = c.title(k);
        } else patch = c.patch();
        const next = { ...st, ...patch };
        const after = totalOf(next);
        if (after >= now) continue;
        picked.push({ title: c.title, detail: c.detail, patch, key });
        st = next;
        now = after;
      }
      // Drop the most disruptive steps that turn out not to be needed (keeps us near the budget, not far under it).
      for (let i = picked.length - 1; i >= 0 && totalOf(apply(base, picked)) <= budget; i--) {
        const without = picked.filter((_, j) => j !== i);
        if (totalOf(apply(base, without)) <= budget) picked.splice(i, 1);
      }
      let cur = base, prev = total;
      const steps = picked.map((p) => {
        cur = { ...cur, ...p.patch };
        const after = totalOf(cur);
        const step = { title: p.title, detail: p.detail, saves: prev - after, after };
        prev = after;
        return step;
      });
      const final = steps.length ? steps[steps.length - 1].after : total;
      return { steps, final, reached: final <= budget, short: Math.max(0, final - budget) };
    };
    const apply = (b, list) => list.reduce((acc, p) => ({ ...acc, ...p.patch }), { ...b });
    // Prefer a plan that reaches the budget with the least wasted headroom; if none does, the closest.
    const cands = orders.map(build);
    cands.sort((x, y) => (x.reached !== y.reached ? (x.reached ? -1 : 1) : x.reached ? budget - x.final - (budget - y.final) : x.final - y.final));
    plan = cands[0];
  }

  return { total, gap, tips, plan };
}
