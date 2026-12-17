import test from "node:test";
import assert from "node:assert/strict";
import { getRuleExtractionReadiness } from "../lib/document-extraction/readiness.ts";

const page = (text = "Invoice Number: INV-100", status = "completed") => ({
  page_number: 1,
  status,
  extracted_text: text,
});

test("marks supported document with non-empty completed text as ready", () => {
  assert.deepEqual(
    getRuleExtractionReadiness({
      document_type: "commercial_invoice",
      page_count: 1,
      document_pages: [page()],
    }),
    { supported: true, complete: true, ready: true },
  );
});

test("does not mark unknown document types as ready", () => {
  const result = getRuleExtractionReadiness({
    document_type: "unknown",
    page_count: 1,
    document_pages: [page()],
  });
  assert.equal(result.supported, false);
  assert.equal(result.complete, true);
  assert.equal(result.ready, false);
});

test("requires every page to be present and completed", () => {
  for (const document_pages of [
    [],
    [page("Invoice Number: INV-100", "pending")],
    [page(), page("Second page")],
  ]) {
    const result = getRuleExtractionReadiness({
      document_type: "commercial_invoice",
      page_count: 1,
      document_pages,
    });
    assert.equal(result.ready, false);
  }
});

test("rejects empty and whitespace-only page text", () => {
  for (const extracted_text of ["", "   \n\t "]) {
    const result = getRuleExtractionReadiness({
      document_type: "commercial_invoice",
      page_count: 1,
      document_pages: [page(extracted_text)],
    });
    assert.equal(result.complete, false);
    assert.equal(result.ready, false);
  }
});

test("requires a positive integer page count", () => {
  for (const page_count of [0, -1, 1.5]) {
    const result = getRuleExtractionReadiness({
      document_type: "commercial_invoice",
      page_count,
      document_pages: [page()],
    });
    assert.equal(result.complete, false);
  }
});
