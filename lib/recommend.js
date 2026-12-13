// Turns the priced lines of an estimate into a plan that fits a budget.
// Pure arithmetic on numbers Olostep already returned. Nothing is looked up or invented here,
// except the 8% extras buffer, which the estimate itself labels as a rule of thumb.

import { toPkr } from "./money.js";

const BUFFER = 0.08;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const rs = (n) => `Rs ${Math.round(n).toLocaleString("en-IN")}`;
const ceil10 = (n) => Math.ceil(n / 10) * 10;

const pickOf = (l, t) => (t === "simple" ? l.low : t === "grand" ? l.high : Math.round((l.low + l.high) / 2));
const unitOf = (l, t) => (t === "simple" ? l.unitLow : t === "grand" ? l.unitHigh : Math.round((l.unitLow + l.unitHigh) / 2));

/** "40 lakh", "4000000", "1.2 crore", "40" (a bare small number means lakh, the way people say it). */
export function parseBudget(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  const n = toPkr(t);
  if (!n) return null;
  if (!/[a-z]/i.test(t) && n < 1000) return n * 1e5;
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
    add({ id: "guests", title: `Invite ${cut} fewer guests`, detail: `Hall and catering cost about ${rs(perHead)} per head here, so each guest trimmed saves that much.`, saves: total - totalOf({ ...base, guestCut: cut }) });
  }
  if (mehndiGuests) add({ id: "mehndi", title: "Host the mehndi at home", detail: `Skips hall catering for ${mehndiGuests} mehndi guests. Home food still costs something, so treat this as the most you could save.`, saves: total - totalOf({ ...base, mehndiHome: true }), upTo: true });
  if (by.decor?.qty > 1) add({ id: "decor", title: "Share one decor setup", detail: "Reuse the barat stage and flowers for the walima instead of paying for a second decor package.", saves: total - totalOf({ ...base, sharedDecor: true }), upTo: true });
  if (tier !== "simple") {
    add({ id: "outfits", title: "Pick dress, sherwani and makeup from the lower end", detail: "Same items, priced at the low end of what the web shows for each.", saves: total - totalOf({ ...base, outfitsLow: true }) });
    add({ id: "photo", title: "Book a smaller photo and video package", detail: "Take the lowest advertised package instead of the middle or top one.", saves: total - totalOf({ ...base, photoLow: true }) });
  }
  if (by.gold?.qty >= 1) {
    const k = gap > 0 ? Math.min(Math.max(1, Math.floor(by.gold.qty / 2)), Math.max(1, Math.ceil(gap / goldRate))) : 1;
    add({ id: "gold", title: `Trim ${k} tola${k > 1 ? "s" : ""} of gold`, detail: `At today's 22k rate that is about ${rs(goldRate)} a tola, before making charges.`, saves: total - totalOf({ ...base, goldCut: k }) });
  }
  tips.sort((a, b) => b.saves - a.saves);

  /* ---- A combined plan that reaches the budget, gentlest cuts first ---- */
  let plan = null;
  if (gap > 0) {
    let s = { ...base };
    let now = total;
    const steps = [];
    const take = (title, detail, next) => {
      const after = totalOf(next);
      if (after >= now) return false;
      steps.push({ title, detail, saves: now - after, after });
      s = next; now = after;
      return true;
    };
    // k-sized steps use the smallest k that reaches the budget, else the biggest sensible k.
    const sized = (field, max, step, title, detail) => {
      if (max <= 0 || now <= budget) return;
      let k = step;
      for (; k < max; k += step) if (totalOf({ ...s, [field]: k }) <= budget) break;
      k = Math.min(k, max);
      take(title(k), detail, { ...s, [field]: k });
    };
    if (tier !== "simple") {
      take("Pick dress, sherwani and makeup from the lower end", "Same items, priced at the low end of what the web shows for each.", { ...s, outfitsLow: true });
      if (now > budget) take("Book a smaller photo and video package", "The lowest advertised package for your city.", { ...s, photoLow: true });
    }
    if (now > budget && by.decor?.qty > 1) take("Share one decor setup", "Reuse the barat stage and flowers for the walima.", { ...s, sharedDecor: true });
    if (now > budget && by.gold?.qty >= 2) sized("goldCut", Math.floor(by.gold.qty / 2), 1, (k) => `Trim ${k} tola${k > 1 ? "s" : ""} of gold`, `Each tola is about ${rs(goldRate)} at today's 22k rate, before making charges.`);
    if (now > budget && mehndiGuests) take("Host the mehndi at home", `No hall catering for ${mehndiGuests} guests. Home food still costs something, so this is the most it could save.`, { ...s, mehndiHome: true });
    if (now > budget && s.tier !== "simple") {
      const next = s.tier === "grand" ? "standard" : "simple";
      take(`Switch to ${cap(next)} style`, `Uses the ${next === "simple" ? "low" : "middle"} end of every remaining price range.`, { ...s, tier: next });
      if (now > budget && next === "standard") take("Switch to Simple style", "Uses the low end of every remaining price range.", { ...s, tier: "simple" });
    }
    if (now > budget && cat) sized("guestCut", ceil10(totalGuests * 0.4), 10, (k) => `Invite ${k} fewer guests`, `About ${rs(perHead)} per head saved on hall and catering.`);
    plan = { steps, final: now, reached: now <= budget, short: Math.max(0, now - budget) };
  }

  return { total, gap, tips, plan };
}
