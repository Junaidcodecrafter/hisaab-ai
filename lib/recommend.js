// Turns the priced lines of an estimate into concrete ways to spend less.
// Pure arithmetic on numbers Olostep already returned. Nothing here is looked up or invented,
// except the 8% extras buffer, which the estimate itself already labels as a rule of thumb.

const BUFFER = 0.08;
const cap = (s) => s[0].toUpperCase() + s.slice(1);

const pickOf = (l, t) => (t === "simple" ? l.low : t === "grand" ? l.high : Math.round((l.low + l.high) / 2));
const unitOf = (l, t) => (t === "simple" ? l.unitLow : t === "grand" ? l.unitHigh : Math.round((l.unitLow + l.unitHigh) / 2));

export function recommend({ lines, tier, budget }) {
  const by = Object.fromEntries(lines.map((l) => [l.id, l]));
  const sum = (t) => lines.reduce((s, l) => s + pickOf(l, t), 0);
  const withBuf = (n) => Math.round(n * (1 + BUFFER));
  const total = withBuf(sum(tier));
  const gap = budget ? total - budget : null;
  const tips = [];
  const add = (t) => t.saves > 0 && tips.push(t);

  // 1. A step down in style
  const lower = tier === "grand" ? "standard" : tier === "standard" ? "simple" : null;
  if (lower) {
    add({
      id: "tier",
      title: `Switch to ${cap(lower)} style`,
      detail: `Uses the ${lower === "simple" ? "low" : "middle"} end of every price range instead of the ${tier === "grand" ? "high" : "middle"} end.`,
      saves: total - withBuf(sum(lower)),
    });
  }

  // 2. Guests and catering
  const cat = by.catering;
  if (cat) {
    const perHead = withBuf(unitOf(cat, tier));
    const n = cat.qty;
    if (n >= 50) {
      const cut = Math.max(10, Math.round((n * 0.1) / 10) * 10);
      add({ id: "guests", title: `Invite ${cut} fewer guests`, detail: `Hall and catering cost about ${pkrNum(perHead)} per head here, so each guest trimmed saves that much.`, saves: cut * perHead });
    }
    const mehndi = (cat.qtyLabel || "").match(/(\d+) at mehndi/);
    if (mehndi) {
      const m = Number(mehndi[1]);
      add({ id: "mehndi", title: "Host the mehndi at home", detail: `Skips hall catering for ${m} mehndi guests. Home food still costs something, so treat this as the most you could save.`, saves: m * perHead, upTo: true });
    }
  }

  // 3. Decor shared between functions
  const decor = by.decor;
  if (decor && decor.qty > 1) {
    add({ id: "decor", title: "Share one decor setup", detail: "Reuse the barat stage and flowers for the walima instead of paying for a second decor package.", saves: withBuf(unitOf(decor, tier)), upTo: true });
  }

  // 4. Outfits and makeup from the lower end of their range
  if (tier !== "simple") {
    const outfits = ["bridal", "groom", "makeup"].map((id) => by[id]).filter(Boolean);
    const s = outfits.reduce((a, l) => a + (pickOf(l, tier) - l.low), 0);
    if (outfits.length) add({ id: "outfits", title: "Pick dress, sherwani and makeup from the lower end", detail: "Same items, priced at the low end of what the web shows for each.", saves: withBuf(s) });
    const photo = by.photo;
    if (photo) add({ id: "photo", title: "Book a smaller photo and video package", detail: "Take the lowest advertised package instead of the middle or top one.", saves: withBuf(pickOf(photo, tier) - photo.low) });
  }

  // 5. Gold
  const gold = by.gold;
  if (gold && gold.qty >= 1) {
    add({ id: "gold", title: "Trim 1 tola of gold", detail: `At today's 22k rate that is ${pkrNum(gold.unitLow)} a tola, before making charges.`, saves: withBuf(gold.unitLow) });
  }

  tips.sort((a, b) => b.saves - a.saves);
  return { total, gap, tips };
}

function pkrNum(n) {
  return `Rs ${Math.round(n).toLocaleString("en-IN")}`;
}
