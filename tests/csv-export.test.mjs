import test from "node:test";
import assert from "node:assert/strict";
import { createCsv } from "../lib/export/csv.ts";

test("creates CSV with UTF-8 BOM and escapes commas, quotes, and line breaks", () => {
  const csv = createCsv(["filename", "evidence"], [
    ["invoice, final.pdf", 'Total: "100"\nPaid'],
  ]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /"invoice, final\.pdf"/);
  assert.match(csv, /"Total: ""100""\nPaid"/);
});

test("neutralizes spreadsheet formula prefixes in untrusted cell values", () => {
  const csv = createCsv(["filename", "value"], [
    ["=HYPERLINK(\"https://example.com\",\"open\")", "+cmd|' /C calc'!A0"],
    ["  @SUM(1,1)", "-1+2"],
    ["\t=1+1", "ordinary text"],
  ]);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /'\+cmd/);
  assert.match(csv, /'  @SUM/);
  assert.match(csv, /'-1\+2/);
  assert.match(csv, /'\t=1\+1/);
  assert.match(csv, /ordinary text/);
});
