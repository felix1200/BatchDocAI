import test from "node:test";
import assert from "node:assert/strict";
import { parseOcrPages } from "../lib/extraction/ocr.ts";

test("validates and preserves OCR page order", () => {
  const result = parseOcrPages({
    pages: [
      { index: 0, markdown: " Invoice # 100 " },
      { index: 1, markdown: "Total: $120.00" },
    ],
  }, 2);
  assert.deepEqual(result, [
    { index: 0, markdown: "Invoice # 100" },
    { index: 1, markdown: "Total: $120.00" },
  ]);
});

test("rejects incomplete or out-of-order OCR page results", () => {
  assert.throws(() => parseOcrPages({ pages: [{ index: 0, markdown: "one" }] }, 2), /OCR_PAGE_COUNT_MISMATCH/);
  assert.throws(() => parseOcrPages({ pages: [{ index: 1, markdown: "one" }] }, 1), /OCR_INVALID_PAGE/);
  assert.throws(() => parseOcrPages({ pages: [{ index: 0, markdown: 3 }] }, 1), /OCR_INVALID_PAGE/);
});
