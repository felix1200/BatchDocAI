import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { renderPdfPageToPng } from "../lib/extraction/pdf-render.ts";

async function extractPageText(bytes, pageNumber = 1) {
  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    stopAtErrors: true,
  });
  const pdf = await loadingTask.promise;
  try {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    return content.items
      .map(item => typeof item.str === "string" ? item.str : "")
      .filter(Boolean)
      .join(" ")
      .trim();
  } finally {
    await loadingTask.destroy();
  }
}

test("PDF.js extracts selectable text from a generated commercial invoice page", async () => {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const page = document.addPage([612, 792]);
  page.drawText("Invoice Number: INV-QA-2026-1048", {
    x: 54, y: 720, size: 14, font, color: rgb(0, 0, 0),
  });
  page.drawText("Total Due: USD 939.60", {
    x: 54, y: 690, size: 12, font, color: rgb(0, 0, 0),
  });
  const bytes = await document.save({ useObjectStreams: false });
  const text = await extractPageText(bytes);

  assert.match(text, /INV-QA-2026-1048/);
  assert.match(text, /USD 939\.60/);
});

test("PDF.js identifies a graphic-only scanned-style page as having no selectable text", async () => {
  const document = await PDFDocument.create();
  const page = document.addPage([612, 792]);
  page.drawRectangle({
    x: 54, y: 600, width: 500, height: 120,
    borderWidth: 2, borderColor: rgb(0, 0, 0),
  });
  const bytes = await document.save({ useObjectStreams: false });
  const text = await extractPageText(bytes);

  assert.equal(text, "");
});

test("PDF.js renders a scanned-style PDF page to a PNG for image OCR", async () => {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const page = document.addPage([612, 792]);
  page.drawText("INVOICE 2026-TEST-001", {
    x: 54, y: 720, size: 22, font, color: rgb(0, 0, 0),
  });
  page.drawText("TOTAL USD 125.50", {
    x: 54, y: 680, size: 18, font, color: rgb(0, 0, 0),
  });
  const bytes = await document.save({ useObjectStreams: false });
  const png = await renderPdfPageToPng(new Uint8Array(bytes), 1);

  assert.ok(png.length > 1000);
  assert.deepEqual([...png.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  await assert.rejects(renderPdfPageToPng(new Uint8Array(bytes), 2), /PDF_PAGE_NUMBER_OUT_OF_RANGE/);
});
