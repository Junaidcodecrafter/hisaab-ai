// Money helpers, Pakistani style (lakh / crore).

/** Pull a rupee number out of whatever the web gave us: 1500, "1,500", "Rs. 2,000", "2.5 lakh", "1.2 crore", "150k".
 *  Ignores karat labels ("22k") and years ("2026"), prefers the figure next to Rs/PKR, rejects negatives. */
export function toPkr(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return isFinite(v) && v > 0 ? v : null;
  let s = String(v).toLowerCase().replace(/,/g, "").trim();
  if (/^[-−–]/.test(s)) return null;
  s = s.replace(/\b(?:18|21|22|24)\s*(?:k|kt|karat|carat)\b/g, " ");
  const unit = "(crore|cr|lakh|lac|lakhs|k|thousand|million|m)?";
  let m = s.match(new RegExp("(?:rs\\.?|pkr|₨)\\s*(\\d+(?:\\.\\d+)?)\\s*" + unit));
  if (!m) {
    // No currency marker: take the first figure that isn't a bare year such as 2026.
    for (const c of s.matchAll(new RegExp("(\\d+(?:\\.\\d+)?)\\s*" + unit, "g"))) {
      const n0 = parseFloat(c[1]);
      if (!c[2] && Number.isInteger(n0) && n0 >= 2020 && n0 <= 2035) continue;
      m = c;
      break;
    }
  }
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
  if (a >= 1e7) return `${sign}Rs ${trim2(a / 1e7)} crore`;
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

function trim2(x) {
  return (Math.round(x * 100) / 100).toString();
}

/** "1 tola" / "2.5 tolas" */
export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many || one + "s"}`;
}
