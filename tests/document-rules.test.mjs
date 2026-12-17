import test from "node:test";
import assert from "node:assert/strict";
import { extractRuleSuggestions } from "../lib/document-extraction/rules.ts";

function values(type, text, page = 1) {
  const result = extractRuleSuggestions(type, [{ page_number: page, extracted_text: text }]);
  assert.ok(result);
  return Object.fromEntries(result.map(item => [item.rule.key, item]));
}

test("extracts labeled commercial invoice fields", () => {
  const result = values("commercial_invoice", [
    "Invoice Number: NS-INV-2026-1042",
    "Invoice Date: December 10, 2026",
    "Due Date: January 9, 2027",
    "Currency: USD",
    "Subtotal: $640.00",
    "Tax: $51.20",
    "Total Due: $691.20",
  ].join("\n"));
  assert.equal(result.invoice_number.value, "NS-INV-2026-1042");
  assert.equal(result.invoice_date.value, "December 10, 2026");
  assert.equal(result.due_date.value, "January 9, 2027");
  assert.equal(result.subtotal.value, "640.00");
  assert.equal(result.tax.value, "51.20");
  assert.equal(result.total.value, "691.20");
  assert.equal(result.currency.value, "USD");
});

test("uses purchase-order-specific keys and date labels", () => {
  const result = values("purchase_order", [
    "Purchase Order Number: CG-PO-2026-077",
    "Order Date: December 11, 2026",
    "Requested Delivery: December 22, 2026",
    "Subtotal: $900.00",
    "Tax: $72.00",
    "Total: $972.00",
  ].join("\n"));
  assert.equal(result.purchase_order_number.value, "CG-PO-2026-077");
  assert.equal(result.order_date.value, "December 11, 2026");
  assert.equal(result.delivery_date.value, "December 22, 2026");
  assert.equal(result.subtotal.value, "900.00");
  assert.equal(result.total.value, "972.00");
  assert.equal("invoice_number" in result, false);
});

test("does not mislabel purchase-order references as invoice number or invoice date", () => {
  const result = values("commercial_invoice", [
    "Purchase Order Number: CG-PO-2026-077",
    "Order Date: December 11, 2026",
    "Invoice Date: December 12, 2026",
    "Invoice Number: INV-2026-009",
  ].join("\n"));
  assert.equal(result.invoice_number.value, "INV-2026-009");
  assert.equal(result.invoice_date.value, "December 12, 2026");
});

test("extracts contract parties, dates, and payment terms", () => {
  const result = values("business_contract", [
    "Party A: Cedar Grove Design Studio LLC",
    "Party B: Northstar Digital Operations Inc.",
    "Effective Date: January 1, 2027",
    "Expiration Date: December 31, 2027",
    "Payment Terms: Monthly service fee of USD 2,400 payable within fifteen days.",
  ].join("\n"));
  assert.equal(result.party_a.value, "Cedar Grove Design Studio LLC");
  assert.equal(result.party_b.value, "Northstar Digital Operations Inc.");
  assert.equal(result.effective_date.value, "January 1, 2027");
  assert.equal(result.end_date.value, "December 31, 2027");
  assert.match(result.payment_terms.value, /USD 2,400/);
});


test("deduplicates contract party names repeated on signature pages", () => {
  const result = values("business_contract", [
    "This Agreement is entered into by Party A: Cedar Grove Design Studio LLC, a fictional Oregon limited liability",
    "company, and Party B: Northstar Digital Operations Inc., a fictional Washington corporation.",
    "Party A — Cedar Grove Design Studio LLC",
    "Party B — Northstar Digital Operations Inc.",
  ].join("\\n"));
  assert.equal(result.party_a.value, "Cedar Grove Design Studio LLC");
  assert.equal(result.party_b.value, "Northstar Digital Operations Inc.");
  assert.equal(result.party_a.page, 1);
  assert.equal(result.party_b.page, 1);
});

test("leaves conflicting totals blank for manual review", () => {
  const result = values("commercial_invoice", [
    "Subtotal: 500.00",
    "Tax: 40.00",
    "Total Due: 540.00",
    "Grand Total: 550.00",
  ].join("\n"));
  assert.equal(result.total.value, null);
  assert.match(result.total.evidence, /Multiple different labeled values/);
});

test("preserves source page and refuses unknown document types", () => {
  const result = values("commercial_invoice", "Invoice Number: PAGE-2-INV", 2);
  assert.equal(result.invoice_number.page, 2);
  assert.equal(extractRuleSuggestions("unknown", [{ page_number: 1, extracted_text: "Invoice Number: X" }]), null);
});
