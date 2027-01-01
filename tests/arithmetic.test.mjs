import test from "node:test";
import assert from "node:assert/strict";
import { parseAmount, validateInvoiceArithmetic } from "../lib/validation/arithmetic.ts";

test("parses common US and EU formatted amounts", () => {
  assert.equal(parseAmount("USD 419.00"), 419);
  assert.equal(parseAmount("$1,234.56"), 1234.56);
  assert.equal(parseAmount("1.234,56 EUR"), 1234.56);
  assert.equal(parseAmount("(50.25)"), -50.25);
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount("N/A"), null);
});

test("flags invoice arithmetic mismatches without modifying values", () => {
  assert.deepEqual(
    validateInvoiceArithmetic({ lineAmounts: ["100.00", "20.00"], subtotal: "120.00", tax: "10.00", total: "130.00" }),
    [],
  );
  const warnings = validateInvoiceArithmetic({ lineAmounts: ["100.00", "20.00"], subtotal: "120.00", tax: "10.00", total: "140.00" });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Subtotal 120\.00 \+ tax 10\.00 = 130\.00, but the total says 140\.00/);
});
