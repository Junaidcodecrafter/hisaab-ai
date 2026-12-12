"use client";

import { useState } from "react";
import { pkr } from "../lib/money.js";
import { toPkr } from "../lib/money.js";
import { recommend } from "../lib/recommend.js";

export default function Recommend({ lines, tier, onUseBudget }) {
  const [text, setText] = useState("");
  const budget = text.trim() ? toPkr(text) : null;
  const r = recommend({ lines, tier, budget });
  const over = r.gap !== null && r.gap > 0;
  const under = r.gap !== null && r.gap <= 0;

  return (
    <section className="reco card">
      <div className="reco-h">
        <div>
          <h2>Make it fit your budget</h2>
          <p>Tell Hisaab what you can spend. It works out where to trim, using the prices it just found.</p>
        </div>
        <label className="reco-in">
          <span>Your budget</span>
          <input className="input" inputMode="decimal" placeholder="e.g. 40 lakh" value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>

      {budget && (
        <div className={`reco-sum ${over ? "over" : "ok"}`} role="status">
          {over && <><b>{pkr(r.gap)} over budget.</b> The estimate is {pkr(r.total)} against your {pkr(budget)}.</>}
          {under && <><b>{pkr(-r.gap)} to spare.</b> The estimate is {pkr(r.total)} against your {pkr(budget)}.</>}
          {under && <button className="link" onClick={() => onUseBudget(budget)}>Track spending against {pkr(budget)}</button>}
        </div>
      )}
      {text.trim() && !budget && <div className="reco-sum over" role="alert">Couldn't read that. Try a number such as 4000000 or 40 lakh.</div>}

      <ol className="reco-list">
        {r.tips.map((t) => {
          const closes = over ? Math.min(100, Math.round((t.saves / r.gap) * 100)) : null;
          return (
            <li key={t.id}>
              <div>
                <b>{t.title}</b>
                <span>{t.detail}</span>
              </div>
              <div className="reco-save">
                <strong>{t.upTo ? "up to " : ""}{pkr(t.saves)}</strong>
                {closes !== null && <em>{closes >= 100 ? "closes the gap alone" : `closes ${closes}% of the gap`}</em>}
              </div>
            </li>
          );
        })}
        {r.tips.length === 0 && <li><div><b>Nothing left to trim.</b><span>This is already the lowest-cost version of this plan.</span></div></li>}
      </ol>
      <p className="reco-note">These savings overlap, so they won't add up exactly. Change one thing, run the estimate again and check the new total. They are worked out from the prices above, not from new lookups.</p>
    </section>
  );
}
