// The Hisaab agent: turns a family's wedding plan into a live, sourced estimate.
// Every price comes from Olostep at request time. Nothing is hard-coded except the
// quantities the family enters and one clearly labelled buffer.

import { answer, search } from "./olostep.js";
import { toPkr } from "./money.js";

const RANGE = { low_pkr: "", high_pkr: "", what_it_covers: "" };
const year = () => new Date().getFullYear();
const tierWords = { simple: "simple / budget", standard: "mid-range", grand: "premium designer" };

// Small in-memory cache so repeat demos don't burn credits (per server instance, 6h).
const cache = new Map();
const TTL = 6 * 3600 * 1000;
export async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return { ...hit.value, cached: true };
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  return value;
}

/** Build the list of lookups for this plan. Each lookup = one Olostep call. */
export function planLookups(plan) {
  const { city, guests, goldTolas, tier } = plan;
  const functions = Object.entries(guests).filter(([, n]) => n > 0);
  const totalGuests = functions.reduce((s, [, n]) => s + n, 0);
  const tw = tierWords[tier] || tierWords.standard;
  const L = [];

  if (totalGuests > 0) {
    L.push({
      id: "catering",
      label: "Hall & catering",
      task: `What is the current per-head price range in PKR for a wedding marquee or banquet hall in ${city}, Pakistan, including a standard wedding menu (one main dish with rice, naan, salad and dessert, as allowed under the one-dish rule), in ${year()}? Use prices advertised by halls, marquees and caterers in ${city}.`,
      format: { low_pkr_per_head: "", high_pkr_per_head: "", what_it_covers: "" },
      qty: totalGuests,
      qtyLabel: functions.map(([f, n]) => `${n} at ${f}`).join(", "),
      perUnit: true,
      read: (j) => [toPkr(j.low_pkr_per_head), toPkr(j.high_pkr_per_head)],
    });
    L.push({
      id: "decor",
      label: "Stage & venue decor",
      task: `What is the current price range in PKR for a ${tw} wedding stage and venue decor package for one function in ${city}, Pakistan, in ${year()}? Use prices from decorators and event planners in ${city}.`,
      format: RANGE,
      qty: functions.length,
      qtyLabel: `${functions.length} function${functions.length > 1 ? "s" : ""}`,
      perUnit: true,
      read: rangeOf,
    });
    L.push({
      id: "photo",
      label: "Photography & video",
      task: `What is the current price range in PKR for a ${tw} wedding photography and videography package covering ${functions.length} event(s) in ${city}, Pakistan, in ${year()}? Use prices from photographers' websites and listings.`,
      format: RANGE,
      qty: 1,
      qtyLabel: `${functions.length} event package`,
      read: rangeOf,
    });
  }
  if (guests.mehndi > 0) {
    L.push({
      id: "mehndi",
      label: "Mehndi setup & dhol",
      task: `What is the current price range in PKR for a ${tw} mehndi night setup in ${city}, Pakistan (mehndi decor, swings/props, and a dhol player), in ${year()}?`,
      format: RANGE,
      qty: 1,
      qtyLabel: "1 night",
      read: rangeOf,
    });
  }
  L.push({
    id: "bridal",
    label: "Bridal dress",
    task: `What is the current price range in PKR for a ${tw} bridal (barat) lehenga or gharara in Pakistan in ${year()}? Use prices listed on Pakistani designer and boutique websites.`,
    format: RANGE,
    qty: 1,
    qtyLabel: "1 outfit",
    read: rangeOf,
  });
  L.push({
    id: "groom",
    label: "Groom's sherwani",
    task: `What is the current price range in PKR for a ${tw} groom's wedding sherwani with kulla/turban in Pakistan in ${year()}? Use prices listed on Pakistani menswear and designer websites.`,
    format: RANGE,
    qty: 1,
    qtyLabel: "1 outfit",
    read: rangeOf,
  });
  L.push({
    id: "makeup",
    label: "Bridal makeup",
    task: `What is the current price range in PKR for a ${tw} bridal makeup package (barat look) at salons in ${city}, Pakistan, in ${year()}? Use prices listed by salons in ${city}.`,
    format: RANGE,
    qty: 1,
    qtyLabel: "barat look",
    read: rangeOf,
  });
  if (goldTolas > 0) {
    L.push({
      id: "gold",
      label: "Gold jewellery (22k)",
      task: `What is today's gold rate in Pakistan in PKR per tola, for 24 karat and 22 karat, as published by Pakistani bullion/sarafa rate websites today?`,
      format: { rate_24k_per_tola: "", rate_22k_per_tola: "", date_of_rate: "" },
      qty: goldTolas,
      qtyLabel: `${goldTolas} tola${goldTolas > 1 ? "s" : ""}, before making charges`,
      perUnit: true,
      read: (j) => {
        const r22 = toPkr(j.rate_22k_per_tola) || (toPkr(j.rate_24k_per_tola) ? Math.round(toPkr(j.rate_24k_per_tola) * 0.916) : null);
        return [r22, r22];
      },
      noteOf: (j) => (j.date_of_rate ? `Rate dated ${j.date_of_rate}` : ""),
    });
  }
  return L;
}

function rangeOf(j) {
  let lo = toPkr(j.low_pkr);
  let hi = toPkr(j.high_pkr);
  if (lo && !hi) hi = lo;
  if (hi && !lo) lo = hi;
  if (lo && hi && lo > hi) [lo, hi] = [hi, lo];
  return [lo, hi];
}

/** Run one lookup against Olostep and turn it into a priced line. */
export async function runLookup(lk) {
  const res = await cached(lk.task, () => answer(lk.task, lk.format));
  const [lo, hi] = lk.read(res.json || {});
  if (!lo || !hi) {
    return { id: lk.id, label: lk.label, status: "unpriced", sources: res.sources, note: "Couldn't find a reliable price this time." };
  }
  return {
    id: lk.id,
    label: lk.label,
    status: "priced",
    qty: lk.qty,
    qtyLabel: lk.qtyLabel,
    unitLow: lo,
    unitHigh: hi,
    perUnit: !!lk.perUnit,
    low: lo * lk.qty,
    high: hi * lk.qty,
    covers: (res.json && (res.json.what_it_covers || "")) || "",
    note: lk.noteOf ? lk.noteOf(res.json) : "",
    sources: (res.sources || []).slice(0, 4),
    cached: !!res.cached,
  };
}

/** Find real venues in the city so the family has somewhere to call. */
export async function findVenues(city) {
  const res = await cached(`venues:${city}`, () => search(`wedding marquee banquet hall per head price ${city} Pakistan`, 8));
  return res.links.filter((l) => l.url).slice(0, 6);
}
