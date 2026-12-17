import test from "node:test";
import assert from "node:assert/strict";
import { parseUsdAmountToMinor } from "../lib/waffo/money.ts";

test("parses USD display amounts into exact minor units", () => {
  assert.equal(parseUsdAmountToMinor("$12.34"), 1234);
  assert.equal(parseUsdAmountToMinor("12.3"), 1230);
  assert.equal(parseUsdAmountToMinor("1,234.56"), 123456);
  assert.equal(parseUsdAmountToMinor("9"), 900);
});

test("rejects absent, zero, malformed, and unsupported precision values", () => {
  for (const value of [undefined, null, 0, "0", "$0.00", "-1.00", "12.345", "1,23.00", "USD 12.00", "NaN"]) {
    assert.equal(parseUsdAmountToMinor(value), null, String(value));
  }
});
