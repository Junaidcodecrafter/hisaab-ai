import test from "node:test";
import assert from "node:assert/strict";
import { recommend, parseBudget } from "../lib/recommend.js";

const L = [
  { id: "catering", qty: 950, qtyLabel: "150 at mehndi, 400 at barat, 400 at walima", unitLow: 1800, unitHigh: 3500, low: 1710000, high: 3325000 },
  { id: "decor", qty: 2, unitLow: 150000, unitHigh: 450000, low: 300000, high: 900000 },
  { id: "photo", qty: 1, low: 120000, high: 350000, unitLow: 120000, unitHigh: 350000 },
  { id: "bridal", qty: 1, low: 150000, high: 900000, unitLow: 150000, unitHigh: 900000 },
  { id: "groom", qty: 1, low: 50000, high: 250000, unitLow: 50000, unitHigh: 250000 },
  { id: "makeup", qty: 1, low: 40000, high: 150000, unitLow: 40000, unitHigh: 150000 },
  { id: "gold", qty: 5, unitLow: 450000, unitHigh: 450000, low: 2250000, high: 2250000 },
];

test("parseBudget", () => {
  assert.equal(parseBudget("40"), 4000000);
  assert.equal(parseBudget("40 lakh"), 4000000);
  assert.equal(parseBudget("Rs 40"), 4000000);
  assert.equal(parseBudget("1.2 crore"), 12000000);
  assert.equal(parseBudget("4000000"), 4000000);
  assert.equal(parseBudget("1500"), null);
  assert.equal(parseBudget("abc"), null);
});

test("the plan stops near the budget instead of overshooting", () => {
  for (const lakh of [40, 45, 50, 55]) {
    const budget = lakh * 1e5;
    const r = recommend({ lines: L, tier: "standard", budget });
    if (r.plan.reached) {
      assert.ok(r.plan.final <= budget, `final ${r.plan.final} within ${budget}`);
      assert.ok(r.plan.final >= budget * 0.8, `final ${r.plan.final} is not far below ${budget}`);
    }
  }
});

test("under budget gives no plan, and savings never repeat", () => {
  const r = recommend({ lines: L, tier: "standard", budget: 9e7 });
  assert.equal(r.plan, null);
  const saves = r.tips.map((t) => t.saves);
  assert.equal(new Set(saves).size, saves.length);
});
