// Money helpers, Pakistani style (lakh / crore).

/** Pull a rupee number out of whatever the web gave us: 1500, "1,500", "Rs. 2,000", "2.5 lakh", "1.2 crore", "150k". */
export function toPkr(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return isFinite(v) && v > 0 ? v : null;
  const s = String(v).toLowerCase().replace(/,/g, "");
  const m = s.match(/(\d+(?:\.\d+)?)\s*(crore|cr|lakh|lac|lakhs|k|thousand|million|m)?/);
  if (!m) return null;
  let n = parseFloat(m[1]);
  const u = m[2];
  if (u === "crore" || u === "cr") n *= 1e7;
  else if (u === "lakh" || u === "lac" || u === "lakhs") n *= 1e5;
  else if (u === "k" || u === "thousand") n *= 1e3;
  else if (u === "million" || u === "m") n *= 1e6;
  return n > 0 ? Math.round(n) : null;
}

/** 3840000 -> "Rs 38.4 lakh"; 52000 -> "Rs 52,000" */
export function pkr(n) {
  if (n === null || n === undefined || !isFinite(n)) return "—";
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a >= 1e7) return `${sign}Rs ${trim(a / 1e7)} crore`;
  if (a >= 1e5) return `${sign}Rs ${trim(a / 1e5)} lakh`;
  return `${sign}Rs ${Math.round(a).toLocaleString("en-IN")}`;
}

/** Exact, with lakh grouping: 3840000 -> "Rs 38,40,000" */
export function pkrExact(n) {
  if (n === null || n === undefined || !isFinite(n)) return "—";
  return `${n < 0 ? "−" : ""}Rs ${Math.round(Math.abs(n)).toLocaleString("en-IN")}`;
}

function trim(x) {
  return (Math.round(x * 10) / 10).toString();
}
