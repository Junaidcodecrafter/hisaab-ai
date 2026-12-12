"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { pkr, pkrExact } from "../lib/money.js";
import Recommend from "./Recommend.js";
import Halls from "./Halls.js";

const BUFFER = 0.08; // cards, transport, gifts, surprises: our rule of thumb, labelled as such
const COLORS = {
  catering: "#8E1B3A", gold: "#C99A2E", decor: "#C2577A", photo: "#5B3A6E",
  mehndi: "#2F7D57", bridal: "#D9826A", groom: "#3D5A80", makeup: "#D7A3B6", buffer: "#B9AEB4",
};
const PRICED = ["Hall & catering", "Gold rate", "Stage decor", "Mehndi night", "Bridal dress", "Sherwani", "Bridal makeup", "Photography"];

const today = () => new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const fav = (u) => `https://www.google.com/s2/favicons?domain=${host(u)}&sz=32`;
const pickOf = (l, tier) => (tier === "simple" ? l.low : tier === "grand" ? l.high : Math.round((l.low + l.high) / 2));

function useStored(key, initial) {
  const [v, setV] = useState(initial);
  const loaded = useRef(false);
  useEffect(() => {
    try { const s = localStorage.getItem(key); if (s) setV(JSON.parse(s)); } catch {}
    loaded.current = true;
  }, [key]);
  useEffect(() => {
    if (!loaded.current) return;
    try { localStorage.setItem(key, JSON.stringify(v)); } catch {}
  }, [key, v]);
  return [v, setV];
}

/** Smoothly counts toward a target number (the total "fills up" as prices arrive). */
function useCountUp(target) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current, t0 = performance.now(), dur = 700;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setV(target); from.current = target; return; }
    let raf;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      const n = Math.round(start + (target - start) * e);
      setV(n); from.current = n;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

function ArchMark({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M4 30V15C4 8 9.5 3 16 1c6.5 2 12 7 12 14v15z" fill="#8E1B3A" />
      <path d="M8 30V16c0-4.5 3.4-8 8-10 4.6 2 8 5.5 8 10v14" fill="none" stroke="#E9C979" strokeWidth="1.4" />
      <rect x="14.4" y="12" width="3.2" height="3.2" transform="rotate(45 16 13.6)" fill="#E9C979" />
    </svg>
  );
}

export default function Home() {
  const [tab, setTab] = useState("estimate");
  const [budget, setBudget] = useStored("hisaab.budget", 0);
  const [kharcha, setKharcha] = useStored("hisaab.kharcha", []);
  const [salami, setSalami] = useStored("hisaab.salami", []);

  return (
    <>
      <header className="nav">
        <div className="wrap nav-in">
          <a className="brand" href="/" aria-label="Hisaab home">
            <ArchMark />
            <span className="name">Hisaab</span>
            <span className="ur" lang="ur">حساب</span>
          </a>
          <nav className="tabs" role="tablist" aria-label="Sections">
            {[["estimate", "Estimate"], ["kharcha", "Kharcha"], ["salami", "Salami"]].map(([id, n]) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{n}</button>
            ))}
          </nav>
          <a className="powered" href="https://www.olostep.com" target="_blank" rel="noreferrer"><i />Live web data by Olostep</a>
        </div>
      </header>

      <main className="wrap">
        {tab === "estimate" && <Estimate onUseBudget={(n) => { setBudget(n); setTab("kharcha"); window.scrollTo({ top: 0 }); }} />}
        {tab === "kharcha" && <Kharcha budget={budget} setBudget={setBudget} rows={kharcha} setRows={setKharcha} />}
        {tab === "salami" && <Salami rows={salami} setRows={setSalami} />}
      </main>

      <footer className="wrap foot">
        <span>Every price is researched live by <a href="https://www.olostep.com" target="_blank" rel="noreferrer">Olostep</a> when you ask, with a link to its source.</span>
        <span>Your kharcha and salami never leave this browser.</span>
      </footer>
    </>
  );
}

/* ================= Estimate ================= */

function Estimate({ onUseBudget }) {
  const [city, setCity] = useState("Lahore");
  const [guests, setGuests] = useState({ mehndi: 150, barat: 400, walima: 400 });
  const [gold, setGold] = useState(5);
  const [tier, setTier] = useState("standard");
  const [run, setRun] = useState(null);
  const busy = run && !run.done;
  const resultsRef = useRef(null);

  async function start(e) {
    e.preventDefault();
    setRun({ mode: null, order: [], lines: {}, search: null, venues: [], done: false, city, date: today(), t0: Date.now() });
    try {
      const res = await fetch("/api/estimate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city, guests, goldTolas: gold, tier }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        throw new Error(j?.error || `the server answered ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const raw = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (raw) apply(JSON.parse(raw));
        }
      }
    } catch (err) {
      setRun((r) => ({ ...r, error: `${err.message.replace(/\.$/, "")}. Please try again.` }));
    }
    setRun((r) => ({ ...r, done: true, t1: r.t1 || Date.now() }));
  }

  function apply(ev) {
    setRun((r) => {
      if (ev.type === "start") return { ...r, mode: ev.mode, plan: ev.plan, order: ev.lookups, calls: Object.fromEntries(ev.lookups.map((l) => [l.id, { status: "queued" }])) };
      if (ev.type === "step") {
        const prev = r.calls?.[ev.id] || {};
        return {
          ...r,
          lines: ev.status === "running" ? r.lines : { ...r.lines, [ev.id]: { status: ev.status, line: ev.line, error: ev.error } },
          calls: { ...r.calls, [ev.id]: { ...prev, status: ev.status, query: ev.query || prev.query, endpoint: ev.endpoint || prev.endpoint, ms: ev.ms, sources: ev.line?.sources?.length || 0 } },
        };
      }
      if (ev.type === "search") return { ...r, search: { ...(r.search || {}), ...ev } };
      if (ev.type === "venues") return { ...r, venues: ev.links };
      if (ev.type === "done") return { ...r, done: true, t1: Date.now() };
      return r;
    });
  }

  useEffect(() => {
    if (run && run.order.length && !run.done && window.innerWidth < 980) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [run?.order.length]); // eslint-disable-line

  const calc = useMemo(() => {
    if (!run) return null;
    const parts = [];
    let low = 0, high = 0, pick = 0;
    for (const { id, label } of run.order) {
      const l = run.lines[id]?.line;
      if (!l || l.status !== "priced") continue;
      const p = pickOf(l, tier);
      low += l.low; high += l.high; pick += p;
      parts.push({ id, label, value: p });
    }
    const buf = Math.round(pick * BUFFER);
    if (run.done && pick) parts.push({ id: "buffer", label: "Extras (8%)", value: buf });
    const finished = run.order.filter(({ id }) => run.lines[id]).length;
    return { parts, buf, pick: pick + (run.done ? buf : 0), low: Math.round(low * (1 + BUFFER)), high: Math.round(high * (1 + BUFFER)), finished, total: run.order.length };
  }, [run, tier]);

  const pricedLines = useMemo(
    () => (run ? run.order.map(({ id }) => run.lines[id]?.line).filter((l) => l && l.status === "priced") : []),
    [run]
  );
  const cateringLine = pricedLines.find((l) => l.id === "catering");
  const hallGuests = run?.plan ? Math.max(run.plan.guests.mehndi, run.plan.guests.barat, run.plan.guests.walima) : 0;
  const shown = useCountUp(calc?.pick || 0);
  const setG = (k) => (e) => setGuests((g) => ({ ...g, [k]: Math.max(0, Number(e.target.value) || 0) }));

  const callsList = run?.order.map(({ id, label }) => ({ id, label, ...(run.calls?.[id] || {}) })) || [];
  const sourcesRead = callsList.reduce((s, c) => s + (c.sources || 0), 0);
  const nCalls = callsList.length + (run?.search ? 1 : 0);
  const secs = run ? (((run.t1 || Date.now()) - run.t0) / 1000).toFixed(1) : 0;

  return (
    <>
      <section className="hero">
        <div>
          <span className="kicker">Live wedding prices for Pakistan</span>
          <h1>Know what your shaadi costs before the first advance.</h1>
          <p className="lede">
            Hisaab's agent checks today's prices in your city for halls, catering, gold, dresses and decor, then adds them up with a source link for every rupee.
          </p>

          <form className="card planner" onSubmit={start}>
            <div>
              <label className="lbl" htmlFor="city">City</label>
              <input id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Lahore, Karachi, Islamabad" required />
            </div>
            <div>
              <span className="lbl">Guests at each function <span className="hint">(0 skips it)</span></span>
              <div className="row3">
                {["mehndi", "barat", "walima"].map((f) => (
                  <label key={f} className="fn">
                    <span>{f[0].toUpperCase() + f.slice(1)}</span>
                    <input className="input" type="number" min="0" max="3000" inputMode="numeric" value={guests[f]} onChange={setG(f)} aria-label={`Guests at ${f}`} />
                  </label>
                ))}
              </div>
            </div>
            <div className="row2">
              <div>
                <label className="lbl" htmlFor="gold">Gold <span className="hint">in tolas</span></label>
                <input id="gold" className="input" type="number" min="0" max="100" step="0.5" value={gold} onChange={(e) => setGold(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div>
                <span className="lbl" id="tier-l">Style</span>
                <div className="seg" role="group" aria-labelledby="tier-l">
                  {[["simple", "Simple"], ["standard", "Standard"], ["grand", "Grand"]].map(([k, n]) => (
                    <button type="button" key={k} aria-pressed={tier === k} onClick={() => setTier(k)}>{n}</button>
                  ))}
                </div>
              </div>
            </div>
            <button className="cta" disabled={busy}>
              {busy ? (<><i className="spin" aria-hidden="true" />Checking today's prices</>) : "Check today's prices"}
            </button>
            <p className="fine">About 30 seconds. Nothing comes from a fixed price list.</p>
          </form>
        </div>

        <div className="arch-wrap">
          <div className="arch" aria-live="polite">
            <div className="a-top">
              <div className="a-city">{run ? `Shaadi in ${run.city}` : "Your shaadi"}</div>
              <div className="a-meta">{run ? `${guests.mehndi + guests.barat + guests.walima} guests, ${gold} tolas, ${tier} style` : "Estimate for today"}</div>
              {run?.mode === "live" && <span className="badge live"><i />Live prices, {run.date}</span>}
              {run?.mode === "sample" && <span className="badge sample">Sample run, not live prices</span>}
            </div>

            {!run && (
              <div className="a-idle">
                <div className="ghost">Rs ? lakh</div>
                Tell Hisaab about the wedding and the total fills in here as each price comes back.
              </div>
            )}

            {run && (
              <>
                <div className="a-total">
                  <div className="t-label">{run.done ? `Total for a ${tier} shaadi` : "Adding up so far"}</div>
                  <div className="t-num">{pkr(shown)}</div>
                  {run.done && calc.pick > 0 && <div className="t-range">Realistic range {pkr(calc.low)} to {pkr(calc.high)}</div>}
                </div>

                {!run.done && (
                  <div className="prog">
                    <div className="p-row"><span>Prices found</span><span>{calc.finished} of {calc.total || "…"}</span></div>
                    <div className="p-bar"><i style={{ width: `${calc.total ? (calc.finished / calc.total) * 100 : 4}%` }} /></div>
                  </div>
                )}

                {calc.parts.length > 0 && (
                  <>
                    <div className="stack" role="img" aria-label="Share of each cost in the total">
                      {calc.parts.map((p) => <i key={p.id} style={{ flexGrow: p.value, background: COLORS[p.id] }} />)}
                    </div>
                    {run.done && (
                      <div className="legend">
                        {[...calc.parts].sort((a, b) => b.value - a.value).slice(0, 6).map((p) => (
                          <span key={p.id}><b style={{ background: COLORS[p.id] }} /><span className="nm">{p.label}</span><em>{Math.round((p.value / calc.pick) * 100)}%</em></span>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {run.done && calc.pick > 0 && (
                  <div className="a-actions">
                    <button className="a-btn gold" onClick={() => onUseBudget(calc.pick)}>Track spending against {pkr(calc.pick)}</button>
                    <button className="a-btn ghost" onClick={() => resultsRef.current?.scrollIntoView({ behavior: "smooth" })}>See every price and its source</button>
                  </div>
                )}
                {run.error && <p className="a-idle" role="alert">{run.error}</p>}
              </>
            )}
          </div>
        </div>
      </section>

      {!run && (
        <div className="priced">
          <span>Priced live:</span>
          {PRICED.map((p) => <span key={p} className="chip">{p}</span>)}
        </div>
      )}

      {run && (
        <div ref={resultsRef} style={{ scrollMarginTop: 84 }}>
          <section className="results">
            <div className="card panel">
              <div className="panel-h">
                <h2>Line by line</h2>
                <span className="sub">{run.city}, {run.date}</span>
              </div>
              <ul className="items">
                {run.order.map(({ id, label }) => {
                  const s = run.lines[id];
                  const l = s?.line;
                  if (!s) {
                    return (
                      <li key={id} className="item wait">
                        <i className="dot" style={{ background: "var(--line)" }} />
                        <div><div className="nm">{label}</div><span className="shimmer" /></div>
                        <div className="am">Searching</div>
                      </li>
                    );
                  }
                  if (s.status === "failed" || l?.status === "unpriced") {
                    return (
                      <li key={id} className="item bad enter">
                        <i className="dot" style={{ background: "var(--line-strong)" }} />
                        <div><div className="nm">{label}</div><div className="qt">{l?.note || "This lookup didn't finish. Run the estimate again to retry it."}</div></div>
                        <div className="am">Not priced</div>
                      </li>
                    );
                  }
                  return (
                    <li key={id} className="item enter">
                      <i className="dot" style={{ background: COLORS[id] }} />
                      <div>
                        <div className="nm">{label}</div>
                        <div className="qt">
                          {l.qtyLabel}
                          {l.perUnit ? `, ${pkrExact(l.unitLow)}${l.unitHigh !== l.unitLow ? ` to ${pkrExact(l.unitHigh)}` : ""} each` : ""}
                          {l.note ? `. ${l.note}` : ""}
                        </div>
                      </div>
                      <div>
                        <div className="am">{pkr(pickOf(l, tier))}</div>
                        {l.low !== l.high && <div className="rg">{pkr(l.low)} to {pkr(l.high)}</div>}
                      </div>
                      <div className="srcs">
                        {l.sources?.length ? l.sources.map((u) => (
                          <a key={u} className="src" href={u} target="_blank" rel="noreferrer" title={u}>
                            <img src={fav(u)} alt="" loading="lazy" /><span>{host(u)}</span>
                          </a>
                        )) : <span className="src none">{l.sample ? "Sample figure, no source" : "No source returned"}</span>}
                      </div>
                    </li>
                  );
                })}
                {run.done && calc.pick > 0 && (
                  <li className="item enter">
                    <i className="dot" style={{ background: COLORS.buffer }} />
                    <div><div className="nm">Cards, transport, gifts, surprises</div><div className="qt">8% on top. A rule of thumb, not a looked-up price.</div></div>
                    <div><div className="am">{pkr(calc.buf)}</div></div>
                  </li>
                )}
              </ul>
              {run.done && calc.pick > 0 && (
                <div className="sumline"><b>Total, {tier} style</b><strong>{pkr(calc.pick)}</strong></div>
              )}
            </div>

            <div className="card panel">
              <div className="panel-h">
                <h2>What the agent did</h2>
                <span className="sub">{run.mode === "sample" ? "Sample run" : "Olostep API"}</span>
              </div>
              <div className="stats">
                <div className="stat"><b>{nCalls}</b><span>Olostep calls</span></div>
                <div className="stat"><b>{sourcesRead}</b><span>sources cited</span></div>
                <div className="stat"><b>{secs}s</b><span>{run.done ? "total time" : "running"}</span></div>
              </div>
              <ol className="calls">
                {callsList.map((c) => (
                  <li key={c.id} className={`call ${c.status === "queued" ? "running" : c.status}`}>
                    <span className="ic">{c.status === "done" && <Check />}</span>
                    <div>
                      <div className="ttl"><span className="ep">answers</span>{c.label}</div>
                      <div className="q">{c.status === "failed" ? "Lookup failed. Retry by running again." : c.status === "done" ? `${c.sources} source${c.sources === 1 ? "" : "s"} read, JSON returned` : "Researching the live web"}</div>
                    </div>
                    <span className="ms">{c.ms ? `${(c.ms / 1000).toFixed(1)}s` : ""}</span>
                  </li>
                ))}
                {run.search && (
                  <li className={`call ${run.search.status}`}>
                    <span className="ic">{run.search.status === "done" && <Check />}</span>
                    <div>
                      <div className="ttl"><span className="ep">searches</span>Halls in {run.city}</div>
                      <div className="q">{run.search.status === "done" ? `${run.search.count} venues found` : run.search.query}</div>
                    </div>
                    <span className="ms">{run.search.ms ? `${(run.search.ms / 1000).toFixed(1)}s` : ""}</span>
                  </li>
                )}
              </ol>
            </div>
          </section>

          {run.done && calc.pick > 0 && (
            <div className="wrap-in">
              <Recommend lines={pricedLines} tier={tier} onUseBudget={onUseBudget} />
            </div>
          )}
          {run.done && hallGuests > 0 && (
            <div className="wrap-in">
              <Halls city={run.city} guests={hallGuests} perHeadHint={cateringLine ? Math.round((cateringLine.unitLow + cateringLine.unitHigh) / 2) : 0} />
            </div>
          )}

          {run.venues?.length > 0 && (
            <section className="halls">
              <h2>More halls to call in {run.city}</h2>
              <p>Found by the agent while it priced your shaadi.</p>
              <ul className="hall-grid">
                {run.venues.map((v) => (
                  <li key={v.url}>
                    <a className="card hall" href={v.url} target="_blank" rel="noreferrer">
                      <img src={fav(v.url)} alt="" loading="lazy" />
                      <div><b>{v.title || host(v.url)}</b><span>{host(v.url)}</span></div>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!run.venues?.length && <div style={{ height: 56 }} />}
        </div>
      )}
    </>
  );
}

function Check() {
  return <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/* ================= Kharcha ================= */

const KINDS = {
  paid: { label: "Paid", cls: "paid" },
  due: { label: "Still to pay", cls: "due" },
  borrowed: { label: "Borrowed", cls: "borrowed" },
  lent: { label: "Lent", cls: "lent" },
};

function Kharcha({ budget, setBudget, rows, setRows }) {
  const [f, setF] = useState({ what: "", who: "", amount: "", kind: "paid" });
  const sum = (k) => rows.filter((r) => r.kind === k).reduce((s, r) => s + r.amount, 0);
  const paid = sum("paid"), due = sum("due"), borrowed = sum("borrowed"), lent = sum("lent");
  const committed = paid + due;
  const left = budget - committed;
  const pct = budget ? Math.min(100, (committed / budget) * 100) : 0;

  function add(e) {
    e.preventDefault();
    const amount = Math.round(Number(f.amount));
    if (!f.what.trim() || !(amount > 0)) return;
    setRows([{ id: crypto.randomUUID(), what: f.what.trim(), who: f.who.trim(), amount, kind: f.kind, date: today() }, ...rows]);
    setF({ what: "", who: "", amount: "", kind: f.kind });
  }

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Kharcha</h1>
          <p>Every rupee going out, and every rupee borrowed to make it happen. Mark a vendor's balance as still to pay, so nothing surprises you on the day.</p>
        </div>
      </div>

      <div className="tiles">
        <div className="card tile hero-t">
          <div className="tl">Budget</div>
          <div className="tv">{budget ? pkr(budget) : "Not set"}</div>
          <input aria-label="Budget in rupees" className="input" style={{ height: 34, marginTop: 8, fontSize: 14 }} type="number" min="0" placeholder="Type a budget in Rs" value={budget || ""} onChange={(e) => setBudget(Math.max(0, Number(e.target.value) || 0))} />
        </div>
        <div className="card tile"><div className="tl">Paid so far</div><div className="tv">{pkr(paid)}</div></div>
        <div className="card tile"><div className="tl">Still to pay vendors</div><div className="tv">{pkr(due)}</div></div>
        <div className={`card tile ${left < 0 ? "warn" : ""}`}>
          <div className="tl">{left < 0 ? "Over budget by" : "Left in budget"}</div>
          <div className="tv">{budget ? pkr(Math.abs(left)) : "—"}</div>
          {budget > 0 && <div className="meter"><i style={{ width: `${pct}%`, background: left < 0 ? "var(--ruby)" : "var(--paid)" }} /></div>}
        </div>
      </div>

      <div className="card ledger">
        <form className="entry" onSubmit={add}>
          <div><label className="lbl" htmlFor="k-what">What for</label><input id="k-what" className="input" value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} placeholder="Marquee advance" /></div>
          <div><label className="lbl" htmlFor="k-who">Paid to, or borrowed from</label><input id="k-who" className="input" value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })} placeholder="Royal Palm" /></div>
          <div><label className="lbl" htmlFor="k-amt">Amount (Rs)</label><input id="k-amt" className="input" type="number" min="1" inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
          <div>
            <label className="lbl" htmlFor="k-kind">Type</label>
            <select id="k-kind" className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <button className="add">Add entry</button>
        </form>

        {rows.length === 0 ? (
          <div className="empty"><b>No entries yet</b>Add the first advance you've paid, or the loan you took for the gold.</div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Date</th><th>What for</th><th>Who</th><th>Type</th><th className="num">Amount</th><th><span className="sr">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td><td>{r.what}</td><td>{r.who}</td>
                    <td><span className={`tag ${KINDS[r.kind].cls}`}>{KINDS[r.kind].label}</span></td>
                    <td className="num">{pkrExact(r.amount)}</td>
                    <td className="act">
                      {r.kind === "due" && <button className="link" onClick={() => setRows(rows.map((x) => (x.id === r.id ? { ...x, kind: "paid" } : x)))}>Mark paid</button>}
                      <button className="link" onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="foot-row">
          <span className="note">{borrowed || lent ? <>Borrowed for the wedding <b>{pkrExact(borrowed)}</b>. Lent to others <b>{pkrExact(lent)}</b>.</> : " "}</span>
          <button className="btn-o" disabled={!rows.length} onClick={() => downloadCsv("kharcha.csv", [["Date", "What for", "Who", "Type", "Amount"], ...rows.map((r) => [r.date, r.what, r.who, KINDS[r.kind].label, r.amount])])}>Download spreadsheet</button>
        </div>
      </div>
    </>
  );
}

/* ================= Salami ================= */

function Salami({ rows, setRows }) {
  const [f, setF] = useState({ name: "", amount: "", dir: "in", occasion: "" });
  const received = rows.filter((r) => r.dir === "in").reduce((s, r) => s + r.amount, 0);
  const given = rows.filter((r) => r.dir === "out").reduce((s, r) => s + r.amount, 0);
  const balances = useMemo(() => {
    const m = new Map();
    for (const r of rows) {
      const k = r.name.trim().toLowerCase();
      const cur = m.get(k) || { name: r.name.trim(), bal: 0 };
      cur.bal += r.dir === "in" ? r.amount : -r.amount;
      m.set(k, cur);
    }
    return [...m.values()].filter((x) => x.bal !== 0).sort((a, b) => b.bal - a.bal);
  }, [rows]);
  const toReturn = balances.filter((b) => b.bal > 0).reduce((s, b) => s + b.bal, 0);

  function add(e) {
    e.preventDefault();
    const amount = Math.round(Number(f.amount));
    if (!f.name.trim() || !(amount > 0)) return;
    setRows([{ id: crypto.randomUUID(), name: f.name.trim(), amount, dir: f.dir, occasion: f.occasion.trim(), date: today() }, ...rows]);
    setF({ name: "", amount: "", dir: f.dir, occasion: "" });
  }

  return (
    <>
      <div className="page-h">
        <div>
          <h1>Salami register</h1>
          <p>Who gave what, and what you gave them. When their family's shaadi comes, Hisaab shows what you owe back, so nobody has to remember.</p>
        </div>
      </div>

      <div className="tiles">
        <div className="card tile hero-t"><div className="tl">To return at their shaadis</div><div className="tv">{pkr(toReturn)}</div></div>
        <div className="card tile"><div className="tl">Salami received</div><div className="tv">{pkr(received)}</div></div>
        <div className="card tile"><div className="tl">Salami given</div><div className="tv">{pkr(given)}</div></div>
        <div className="card tile"><div className="tl">Families recorded</div><div className="tv">{new Set(rows.map((r) => r.name.trim().toLowerCase())).size}</div></div>
      </div>

      <div className="card ledger">
        <form className="entry" onSubmit={add}>
          <div><label className="lbl" htmlFor="n-name">Name or family</label><input id="n-name" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Khalu Aslam" /></div>
          <div><label className="lbl" htmlFor="n-occ">At whose shaadi</label><input id="n-occ" className="input" value={f.occasion} onChange={(e) => setF({ ...f, occasion: e.target.value })} placeholder="Ours, barat" /></div>
          <div><label className="lbl" htmlFor="n-amt">Amount (Rs)</label><input id="n-amt" className="input" type="number" min="1" inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
          <div>
            <label className="lbl" htmlFor="n-dir">Direction</label>
            <select id="n-dir" className="input" value={f.dir} onChange={(e) => setF({ ...f, dir: e.target.value })}>
              <option value="in">They gave us</option>
              <option value="out">We gave them</option>
            </select>
          </div>
          <button className="add">Add to register</button>
        </form>

        {balances.length > 0 && (
          <>
            <h3 className="sec-t">What you owe back</h3>
            <ul className="owe">
              {balances.map((b) => (
                <li key={b.name}>
                  <div className="who">{b.name}</div>
                  <div className={`amt ${b.bal < 0 ? "them" : ""}`}>{pkrExact(Math.abs(b.bal))}</div>
                  <div className="why">{b.bal > 0 ? "Return this at their family's shaadi" : "You've given this much more than they have"}</div>
                </li>
              ))}
            </ul>
          </>
        )}

        {rows.length === 0 ? (
          <div className="empty"><b>The register is empty</b>Start with the envelopes from the barat, one line per family.</div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Date</th><th>Name</th><th>Occasion</th><th>Direction</th><th className="num">Amount</th><th><span className="sr">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.date}</td><td>{r.name}</td><td>{r.occasion}</td>
                    <td><span className={`tag ${r.dir === "in" ? "paid" : "lent"}`}>{r.dir === "in" ? "They gave us" : "We gave them"}</span></td>
                    <td className="num">{pkrExact(r.amount)}</td>
                    <td className="act"><button className="link" onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="foot-row">
          <span className="note"> </span>
          <button className="btn-o" disabled={!rows.length} onClick={() => downloadCsv("salami.csv", [["Date", "Name", "Occasion", "Direction", "Amount"], ...rows.map((r) => [r.date, r.name, r.occasion, r.dir === "in" ? "They gave us" : "We gave them", r.amount])])}>Download spreadsheet</button>
        </div>
      </div>
    </>
  );
}

function downloadCsv(name, rows) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
