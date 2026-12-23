import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import sharp from "sharp";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { renderPdfPageToPng } from "@/lib/extraction/pdf-render";
import { requestQwenOcr } from "@/lib/extraction/ocr";

export const runtime = "nodejs";
export const maxDuration = 60;

function authorized(request: Request) {
  const expected = process.env.OCR_PROVIDER_SMOKE_TOKEN || "";
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\\s+/i, "") || new URL(request.url).searchParams.get("token") || "";
  if (!expected || supplied.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}

async function runSmoke(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (process.env.DOCUMENT_OCR_ENABLED !== "true") {
    return NextResponse.json({ error: "OCR is disabled." }, { status: 503 });
  }

  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0, 0, 0);
  page.drawText("OCR PROVIDER SMOKE TEST", { x: 42, y: 710, size: 24, font: bold, color: black });
  page.drawText("Invoice Number: SMOKE-2026-1223", { x: 42, y: 620, size: 18, font: regular, color: black });
  page.drawText("Invoice Date: 2026-12-23", { x: 42, y: 560, size: 18, font: regular, color: black });
  page.drawText("Currency: USD", { x: 42, y: 500, size: 18, font: regular, color: black });
  page.drawText("Subtotal: 125.00", { x: 42, y: 440, size: 18, font: regular, color: black });
  page.drawText("Tax: 10.00", { x: 42, y: 380, size: 18, font: regular, color: black });
  page.drawText("Total Due: USD 135.00", { x: 42, y: 300, size: 22, font: bold, color: black });

  const pdfBytes = await pdf.save();
  const imageBytes = await renderPdfPageToPng(new Uint8Array(pdfBytes), 1);
  const { data: pixels, info } = await sharp(Buffer.from(imageBytes)).raw().toBuffer({ resolveWithObject: true });
  let darkPixelCount = 0;
  for (let i = 0; i < pixels.length; i += info.channels) {
    if (pixels[i] < 80 && pixels[i + 1] < 80 && pixels[i + 2] < 80) darkPixelCount++;
  }
  if (darkPixelCount < 1000) {
    return NextResponse.json({ ok: false, error: "SMOKE_PDF_RENDERED_BLANK", imageBytes: imageBytes.length, darkPixelCount }, { status: 500 });
  }

  try {
    const dataUrl = "data:image/png;base64," + Buffer.from(imageBytes).toString("base64");
    const recognizedText = await requestQwenOcr(dataUrl);
    const normalized = recognizedText.replace(/\\s+/g, " ").trim();
    const required = ["SMOKE-2026-1223", "125.00", "135.00"];
    const checks = Object.fromEntries(required.map(value => [value, normalized.includes(value)]));
    return NextResponse.json({
      ok: Object.values(checks).every(Boolean),
      transport: "pdfjs-rendered-png-base64",
      pdfBytes: pdfBytes.length,
      imageBytes: imageBytes.length,
      darkPixelCount,
      model: process.env.DOCUMENT_OCR_MODEL || "qwen-vl-ocr",
      recognizedCharacters: recognizedText.length,
      checks,
      recognizedText: recognizedText.slice(0, 2000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR_SMOKE_FAILED";
    return NextResponse.json({ ok: false, transport: "pdfjs-rendered-png-base64", imageBytes: imageBytes.length, darkPixelCount, error: message.replace(/[^A-Z0-9_-]/gi, "_").slice(0, 220) }, { status: 502 });
  }
}

export async function POST(request: Request) { return runSmoke(request); }
export async function GET(request: Request) { return runSmoke(request); }
