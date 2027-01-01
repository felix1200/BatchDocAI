import test from "node:test";
import assert from "node:assert/strict";
import { createSummaryRows, SUMMARY_COLUMNS, createLabelValueExport } from "../lib/export/summary.ts";

test("creates one wide row per document and uses corrected values", () => {
  const rows = createSummaryRows([
    {
      original_filename: "invoice-001.pdf",
      document_type: "commercial_invoice",
      document_extractions: [
        { field_key: "invoice_number", field_value: "INV-001", review_required: true },
        { field_key: "total", field_value: "100.00", user_corrected: true, corrected_value: "105.00" },
        { field_key: "currency", field_value: "USD", review_required: true },
      ],
    },
    {
      original_filename: "contract-001.pdf",
      document_type: "business_contract",
      document_extractions: [
        { field_key: "party_a", field_value: "Acme LLC", review_required: true },
        { field_key: "party_b", field_value: "Northwind Inc.", review_required: true },
      ],
    },
  ]);

  assert.equal(rows.length, 2);
  assert.equal(rows[0].filename, "invoice-001.pdf");
  assert.equal(rows[0].invoice_number, "INV-001");
  assert.equal(rows[0].total, "105.00");
  assert.equal(rows[0].currency, "USD");
  assert.equal(rows[0].corrected_fields, 1);
  assert.equal(rows[0].fields_needing_review, 2);
  assert.equal(rows[1].party_a, "Acme LLC");
  assert.equal(rows[1].party_b, "Northwind Inc.");
  assert.equal(rows[1].invoice_number, "");
});

test("summary columns include document-specific fields and review counts", () => {
  assert.ok(SUMMARY_COLUMNS.includes("purchase_order_number"));
  assert.ok(SUMMARY_COLUMNS.includes("payment_terms"));
  assert.ok(SUMMARY_COLUMNS.includes("fields_needing_review"));
});

test("label/value export puts each field label in its own column with values aligned", () => {
  const sheet = createLabelValueExport([
    {
      original_filename: "invoice-001.pdf",
      document_type: "commercial_invoice",
      document_extractions: [
        { field_key: "invoice_number", field_value: "INV-001", review_required: true },
        { field_key: "due_date", field_value: null, review_required: true },
        { field_key: "total", field_value: "100.00", user_corrected: true, corrected_value: "105.00" },
        { field_key: "currency", field_value: "USD", review_required: true },
      ],
    },
  ]);

  assert.deepEqual(sheet.headers, ["File Name", "Document Type", "Invoice Number", "Due Date", "Total", "Currency"]);
  assert.deepEqual(sheet.rows, [["invoice-001.pdf", "commercial_invoice", "INV-001", "", "105.00", "USD"]]);
});
