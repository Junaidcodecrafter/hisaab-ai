// SAMPLE MODE ONLY. Used when no OLOSTEP_API_KEY is configured, so the interface
// can be tried without credits. These are illustrative figures, not live prices,
// and the UI labels every sample run as such. Live runs never touch this file.

const S = {
  catering: { unitLow: 1800, unitHigh: 3500, covers: "Per head, one main dish, rice, naan, salad, dessert" },
  decor: { unitLow: 150000, unitHigh: 450000, covers: "Stage, entrance, lighting" },
  photo: { unitLow: 120000, unitHigh: 350000, covers: "Photo + highlight video" },
  mehndi: { unitLow: 80000, unitHigh: 250000, covers: "Decor, props, dhol" },
  bridal: { unitLow: 150000, unitHigh: 600000, covers: "Lehenga/gharara" },
  groom: { unitLow: 45000, unitHigh: 180000, covers: "Sherwani + kulla" },
  makeup: { unitLow: 40000, unitHigh: 150000, covers: "Barat look" },
  gold: { unitLow: 450000, unitHigh: 450000, covers: "22k, per tola" },
};

export function sampleLine(lk) {
  const s = S[lk.id];
  return {
    id: lk.id,
    label: lk.label,
    status: "priced",
    qty: lk.qty,
    qtyLabel: lk.qtyLabel,
    unitLow: s.unitLow,
    unitHigh: s.unitHigh,
    perUnit: !!lk.perUnit,
    low: s.unitLow * lk.qty,
    high: s.unitHigh * lk.qty,
    covers: s.covers,
    note: "",
    sources: [],
    sample: true,
  };
}
