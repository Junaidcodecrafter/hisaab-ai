import { test } from "node:test";
import assert from "node:assert/strict";
import { olostepKeys, parseCreditBalance, pickKeyIndex } from "../lib/olostep.js";

test("keys are read in order and deduplicated", () => {
  const env = { OLOSTEP_API_KEY: "k1", OLOSTEP_API_KEY_2: "k2", OLOSTEP_API_KEY_3: "k1", OLOSTEP_API_KEY_4: " k3 " };
  assert.deepEqual(olostepKeys(env), ["k1", "k2", "k3"]);
  assert.deepEqual(olostepKeys({ OLOSTEP_API_KEYS: "a,b, c" }), ["a", "b", "c"]);
  assert.deepEqual(olostepKeys({}), []);
});

test("credit balance is parsed from likely response shapes", () => {
  assert.equal(parseCreditBalance({ credits: 250 }), 250);
  assert.equal(parseCreditBalance({ data: { credits_remaining: "80" } }), 80);
  assert.equal(parseCreditBalance({ lots: [{ remaining_amount: 60 }, { remaining_amount: 50 }] }), 110);
  assert.equal(parseCreditBalance({ credits: 500, usage_enabled: false }), 0);
  assert.equal(parseCreditBalance({ hello: "world" }), null);
  assert.equal(parseCreditBalance(null), null);
});

test("first key with at least the minimum credits is picked", () => {
  assert.equal(pickKeyIndex([500, 300], 100), 0);
  assert.equal(pickKeyIndex([80, 300], 100), 1); // below 100 -> switch
  assert.equal(pickKeyIndex([80, 90, 300], 100), 2);
  assert.equal(pickKeyIndex([null, 300], 100), 0); // unknown balance stays usable
  assert.equal(pickKeyIndex([10, 90, 50], 100), 1); // all low -> most credits wins
});
