import test from "node:test";
import assert from "node:assert/strict";
import { getCreditPacks, formatCreditPackPrice } from "../lib/billing/catalog.ts";

const keys = [
  "WAFFO_PRODUCT_STARTER_ID", "WAFFO_PRODUCT_STARTER_PRICE_CENTS", "WAFFO_PRODUCT_STARTER_CREDITS",
  "WAFFO_PRODUCT_GROWTH_ID", "WAFFO_PRODUCT_GROWTH_PRICE_CENTS", "WAFFO_PRODUCT_GROWTH_CREDITS",
  "WAFFO_PRODUCT_SCALE_ID", "WAFFO_PRODUCT_SCALE_PRICE_CENTS", "WAFFO_PRODUCT_SCALE_CREDITS",
];

function withCleanPackEnv(run) {
  const old = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  try { run(); } finally {
    for (const key of keys) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
  }
}

test("credit catalog hides products until all server-side settings are present", () => {
  withCleanPackEnv(() => {
    process.env.WAFFO_PRODUCT_STARTER_ID = "PROD_test";
    process.env.WAFFO_PRODUCT_STARTER_CREDITS = "100";
    assert.equal(getCreditPacks().length, 0);
  });
});

test("credit catalog exposes only complete product configurations", () => {
  withCleanPackEnv(() => {
    process.env.WAFFO_PRODUCT_STARTER_ID = "PROD_starter";
    process.env.WAFFO_PRODUCT_STARTER_PRICE_CENTS = "900";
    process.env.WAFFO_PRODUCT_STARTER_CREDITS = "100";
    process.env.WAFFO_PRODUCT_GROWTH_ID = "not-a-product-id";
    process.env.WAFFO_PRODUCT_GROWTH_PRICE_CENTS = "2900";
    process.env.WAFFO_PRODUCT_GROWTH_CREDITS = "500";
    const packs = getCreditPacks();
    assert.equal(packs.length, 1);
    assert.equal(packs[0].code, "starter");
    assert.equal(packs[0].amountMinor, 900);
    assert.equal(packs[0].credits, 100);
  });
});

test("credit pack price uses USD minor units", () => {
  assert.equal(formatCreditPackPrice(1299), "$12.99");
});
