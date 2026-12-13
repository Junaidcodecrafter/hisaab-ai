import test from "node:test";
import assert from "node:assert/strict";
import { toPkr, pkr } from "../lib/money.js";

test("toPkr reads common Pakistani price strings", () => {
  assert.equal(toPkr("Rs. 2,000"), 2000);
  assert.equal(toPkr("2.5 lakh"), 250000);
  assert.equal(toPkr("1.2 crore"), 12000000);
  assert.equal(toPkr("150k"), 150000);
  assert.equal(toPkr("PKR 1,800 per head"), 1800);
});
test("toPkr ignores karat labels and years, and rejects negatives", () => {
  assert.equal(toPkr("22k: Rs 369,417"), 369417);
  assert.equal(toPkr("2026 rate Rs 3,500"), 3500);
  assert.equal(toPkr("-500"), null);
  assert.equal(toPkr(""), null);
});
test("pkr formats lakh and crore", () => {
  assert.equal(pkr(3830000), "Rs 38.3 lakh");
  assert.equal(pkr(10400000), "Rs 1.04 crore");
  assert.equal(pkr(52000), "Rs 52,000");
});
