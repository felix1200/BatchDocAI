import test from "node:test";
import assert from "node:assert/strict";
import { parseQwenOcrText } from "../lib/extraction/ocr.ts";

test("reads the Qwen OCR custom result from a Responses API payload", () => {
  const result = parseQwenOcrText({
    output: [{
      type: "message",
      content: [{
        type: "custom",
        ocr_result: " Invoice # 100 \\nTotal: $120.00 ",
      }],
    }],
  });
  assert.equal(result, "Invoice # 100 \\nTotal: $120.00");
});

test("supports the standard output_text fallback", () => {
  assert.equal(parseQwenOcrText({ output_text: " Invoice text " }), "Invoice text");
});

test("rejects a response without an OCR result", () => {
  assert.throws(() => parseQwenOcrText({ output: [] }), /OCR_INVALID_RESPONSE/);
});
