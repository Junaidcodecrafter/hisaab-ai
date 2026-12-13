"use client";

import { useState } from "react";
import { pkr, pkrExact, toPkr } from "../lib/money.js";

const safeHref = (u) => { try { const x = new URL(u); return x.protocol === "http:" || x.protocol === "https:" ? x.href : undefined; } catch { return undefined; } };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

export default function Halls({ city, guests, perHeadHint }) {
  const [state, setState] = useState({ status: "idle" });
  const [maxText, setMaxText] = useState("");
  const [copied, setCopied] = useState("");
  const maxHead = maxText.trim() ? toPkr(maxText) : null;

  async function find() {
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/halls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ city }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `the server answered ${res.status}`);
      setState({ status: "done", halls: j.halls || [], cachedAt: j.cachedAt || null });
    } catch (e) {
      setState({ status: "error", message: String(e.message || e) });
    }
  }

  const message = (h) =>
    `Assalam o Alaikum, I'm planning a shaadi in ${city} for about ${guests} guests. Could you please share your per-head rate, what the menu includes, and which dates you have free? Shukriya. (Found via Hisaab${h.url ? `, ${host(h.url)}` : ""})`;

  async function copy(h) {
    try { await navigator.clipboard.writeText(message(h)); setCopied(h.name); setTimeout(() => setCopied(""), 1800); } catch {}
  }

  const halls = (state.halls || [])
    .map((h) => {
      const tooSmall = h.capacity && h.capacity < guests;
      // "fits" looks at the whole range: only when even the top of the range is within your max.
      const fits = h.low && maxHead ? (h.high || h.low) <= maxHead : null;
      const partly = h.low && maxHead && !fits ? h.low <= maxHead : false;
      return { ...h, tooSmall, fits, partly };
    })
    .sort((a, b) => {
      const rank = (h) => (h.tooSmall ? 2 : h.low ? 0 : 1);
      return rank(a) - rank(b) || (a.low || 1e9) - (b.low || 1e9);
    });

  return (
    <section className="halls-find">
      <div className="hf-h">
        <div>
          <h2>Find a hall that fits your budget</h2>
          <p>Hisaab reads venue listings in {city} and sorts them cheapest first, with phone numbers where venues publish them.</p>
        </div>
        <div className="hf-ctl">
          <label>
            <span>Max per head</span>
            <input className="input" inputMode="decimal" placeholder={perHeadHint ? `e.g. ${Math.round(perHeadHint / 100) * 100}` : "e.g. 2500"} value={maxText} onChange={(e) => setMaxText(e.target.value)} />
          </label>
          <button className="cta" onClick={find} disabled={state.status === "loading"}>
            {state.status === "loading" ? <><span className="spin" />Reading listings</> : state.status === "done" ? "Search again" : "Find halls with prices"}
          </button>
        </div>
      </div>

      {state.status === "loading" && <p className="hf-wait">This takes up to a minute. The agent is reading live venue pages.</p>}
      {state.status === "error" && <p className="hf-err" role="alert">{state.message}</p>}
      {state.status === "done" && halls.length === 0 && <p className="hf-err">No venues with published prices came back this time. Try again, or use the links below.</p>}

      {halls.length > 0 && (
        <ul className="hf-grid">
          {halls.map((h) => (
            <li key={h.name} className={`card hf-card ${h.tooSmall ? "dim" : ""}`}>
              <div className="hf-top">
                <b>{h.name}</b>
                {h.fits === true && <span className="tag fit">Within your max</span>}
                {h.fits === false && h.partly && <span className="tag part">Cheapest menu fits</span>}
                {h.fits === false && !h.partly && <span className="tag over">Above your max</span>}
              </div>
              <div className="hf-meta">{[h.area, h.capacity ? `up to ${h.capacity} guests` : null].filter(Boolean).join(" · ") || city}</div>
              <div className="hf-price">
                {h.low ? (
                  <>
                    <strong>{h.high && h.high !== h.low ? `${pkrExact(h.low)} to ${pkrExact(h.high)}` : `From ${pkrExact(h.low)}`}</strong>
                    <span>per head</span>
                    <em>about {pkr(h.low * guests)} to {pkr((h.high || h.low) * guests)} for {guests} guests, food only</em>
                  </>
                ) : <span>Price on request</span>}
              </div>
              {h.conditions && <div className="hf-meta">Note from listing: {h.conditions}</div>}
              {h.tooSmall && <div className="hf-warn">Capacity {h.capacity} is below your {guests} guests.</div>}
              <div className="hf-act">
                {h.phone?.mobile && <a className="a-chip wa" href={`https://wa.me/${h.phone.e164}?text=${encodeURIComponent(message(h))}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                {h.phone && <a className="a-chip" href={`tel:+${h.phone.e164}`}>Call {h.phone.display}</a>}
                <button className="a-chip" onClick={() => copy(h)}>{copied === h.name ? "Copied" : "Copy message"}</button>
                {h.url && <a className="a-chip" href={safeHref(h.url)} target="_blank" rel="noreferrer noopener">Source: {host(h.url)}</a>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {halls.length > 0 && <p className="hf-note">Prices and phone numbers were read from public listings by Olostep and have not been checked with the venues. Tax, menus and dates change the price, so call to confirm before paying an advance.{state.cachedAt ? ` This list was looked up at ${new Date(state.cachedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} and reused (kept up to 6 hours).` : ""}</p>}
    </section>
  );
}
