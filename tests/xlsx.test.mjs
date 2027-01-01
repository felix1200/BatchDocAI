import test from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { createXlsx } from "../lib/export/xlsx.ts";

function unzipEntries(buffer) {
  const entries = new Map();
  let offset = 0;
  while (offset + 4 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameStart = offset + 30;
    const name = buffer.toString("utf8", nameStart, nameStart + nameLength);
    const dataStart = nameStart + nameLength + extraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    entries.set(name, inflateRawSync(compressed).toString("utf8"));
    offset = dataStart + compressedSize;
  }
  return entries;
}

test("creates a valid minimal XLSX ZIP package with expected worksheet cells", () => {
  const file = createXlsx(
    ["Filename", "Extracted value", "Evidence"],
    [["invoice & order.pdf", "USD 691.20", "Total Due: $691.20"]],
  );
  assert.equal(file.readUInt32LE(0), 0x04034b50);
  const entries = unzipEntries(file);
  assert.deepEqual([...entries.keys()].sort(), [
    "[Content_Types].xml",
    "_rels/.rels",
    "xl/_rels/workbook.xml.rels",
    "xl/workbook.xml",
    "xl/worksheets/sheet1.xml",
  ].sort());
  const sheet = entries.get("xl/worksheets/sheet1.xml");
  assert.match(sheet, /invoice &amp; order\.pdf/);
  assert.match(sheet, /USD 691\.20/);
  assert.match(sheet, /Total Due: \$691\.20/);
  assert.match(entries.get("xl/workbook.xml"), /Extracted Fields/);
});

test("creates an XLSX with headers when there are no extracted rows", () => {
  const entries = unzipEntries(createXlsx(["Filename", "Status"], []));
  const sheet = entries.get("xl/worksheets/sheet1.xml");
  assert.match(sheet, /Filename/);
  assert.match(sheet, /Status/);
  assert.equal((sheet.match(/<row /g) || []).length, 1);
});

test("creates a second worksheet for invoice line items", () => {
  const file = createXlsx(["File Name"], [["invoice.pdf"]], {
    extraSheets: [{ name: "Line Items", headers: ["File Name", "Description", "Amount"], rows: [["invoice.pdf", "Widget A", "20.00"]] }],
  });
  const entries = unzipEntries(file);
  assert.ok(entries.has("xl/worksheets/sheet2.xml"));
  assert.match(entries.get("xl/worksheets/sheet2.xml"), /Widget A/);
  assert.match(entries.get("xl/workbook.xml"), /Line Items/);
});
