import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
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

const glyphs: Record<string, string[]> = {
  A:["01110","10001","10001","11111","10001","10001","10001"], B:["11110","10001","10001","11110","10001","10001","11110"],
  C:["01111","10000","10000","10000","10000","10000","01111"], D:["11110","10001","10001","10001","10001","10001","11110"],
  E:["11111","10000","10000","11110","10000","10000","11111"], F:["11111","10000","10000","11110","10000","10000","10000"],
  G:["01111","10000","10000","10111","10001","10001","01110"], H:["10001","10001","10001","11111","10001","10001","10001"],
  I:["11111","00100","00100","00100","00100","00100","11111"], J:["00111","00010","00010","00010","10010","10010","01100"],
  K:["10001","10010","10100","11000","10100","10010","10001"], L:["10000","10000","10000","10000","10000","10000","11111"],
  M:["10001","11011","10101","10101","10001","10001","10001"], N:["10001","11001","10101","10011","10001","10001","10001"],
  O:["01110","10001","10001","10001","10001","10001","01110"], P:["11110","10001","10001","11110","10000","10000","10000"],
  Q:["01110","10001","10001","10001","10101","10010","01101"], R:["11110","10001","10001","11110","10100","10010","10001"],
  S:["01111","10000","10000","01110","00001","00001","11110"], T:["11111","00100","00100","00100","00100","00100","00100"],
  U:["10001","10001","10001","10001","10001","10001","01110"], V:["10001","10001","10001","10001","10001","01010","00100"],
  W:["10001","10001","10001","10101","10101","10101","01010"], X:["10001","10001","01010","00100","01010","10001","10001"],
  Y:["10001","10001","01010","00100","00100","00100","00100"], Z:["11111","00001","00010","00100","01000","10000","11111"],
  "0":["01110","10001","10011","10101","11001","10001","01110"], "1":["00100","01100","00100","00100","00100","00100","01110"],
  "2":["01110","10001","00001","00010","00100","01000","11111"], "3":["11110","00001","00001","01110","00001","00001","11110"],
  "4":["00010","00110","01010","10010","11111","00010","00010"], "5":["11111","10000","10000","11110","00001","00001","11110"],
  "6":["01110","10000","10000","11110","10001","10001","01110"], "7":["11111","00001","00010","00100","01000","01000","01000"],
  "8":["01110","10001","10001","01110","10001","10001","01110"], "9":["01110","10001","10001","01111","00001","00001","01110"],
  "-":["00000","00000","00000","11111","00000","00000","00000"], ".":["00000","00000","00000","00000","00000","00110","00110"],
  ":":["00000","00110","00110","00000","00110","00110","00000"]
};

function bitmapSvg(lines: string[]) {
  const scale = 7, advance = 6 * scale, lineHeight = 130;
  const rects: string[] = [];
  lines.forEach((line, lineIndex) => {
    [...line].forEach((char, charIndex) => {
      const pattern = glyphs[char];
      if (!pattern) return;
      pattern.forEach((row, y) => [...row].forEach((bit, x) => {
        if (bit === "1") rects.push(`<rect x="${70 + charIndex * advance + x * scale}" y="${70 + lineIndex * lineHeight + y * scale}" width="${scale}" height="${scale}"/>`);
      }));
    });
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="100%" height="100%" fill="white"/><g fill="black">${rects.join("")}</g></svg>`;
}

async function runSmoke(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (process.env.DOCUMENT_OCR_ENABLED !== "true") return NextResponse.json({ error: "OCR is disabled." }, { status: 503 });

  let admin;
  try { admin = createAdminClient(); } catch { return NextResponse.json({ error: "Storage unavailable." }, { status: 503 }); }
  const objectPath = "ocr-tmp/provider-smoke/" + crypto.randomUUID() + ".png";
  try {
    const lines = ["INVOICE SMOKE TEST","NUMBER SMOKE-2026-1223","DATE 2026-12-23","CURRENCY USD","SUBTOTAL 125.00","TAX 10.00","TOTAL DUE USD 135.00"];
    const bitmapPng = await sharp(Buffer.from(bitmapSvg(lines))).png().toBuffer();
    const pdf = await PDFDocument.create();
    const embeddedImage = await pdf.embedPng(bitmapPng);
    const page = pdf.addPage([800, 500]);
    page.drawImage(embeddedImage, { x: 0, y: 0, width: 800, height: 500 });
    const pdfBytes = await pdf.save();
    const imageBytes = await renderPdfPageToPng(new Uint8Array(pdfBytes), 1);
    const { data: pixels, info } = await sharp(Buffer.from(imageBytes)).raw().toBuffer({ resolveWithObject: true });
    let darkPixelCount = 0;
    for (let i = 0; i < pixels.length; i += info.channels) {
      if (pixels[i] < 80 && pixels[i + 1] < 80 && pixels[i + 2] < 80) darkPixelCount++;
    }
    if (darkPixelCount < 1000) return NextResponse.json({ ok: false, error: "SMOKE_PDF_RENDERED_BLANK", imageBytes: imageBytes.length, darkPixelCount }, { status: 500 });

    const { error: uploadError } = await admin.storage.from("private-documents").upload(objectPath, Buffer.from(imageBytes), { contentType: "image/png", upsert: false });
    if (uploadError) throw new Error("SMOKE_TEMP_UPLOAD_FAILED");
    const { data: signed, error: signedError } = await admin.storage.from("private-documents").createSignedUrl(objectPath, 120);
    if (signedError || !signed?.signedUrl) throw new Error("SMOKE_SIGNED_URL_FAILED");

    const recognizedText = await requestQwenOcr(signed.signedUrl);
    const normalized = recognizedText.replace(/\\s+/g, " ").trim();
    const required = ["SMOKE-2026-1223", "125.00", "135.00"];
    const checks = Object.fromEntries(required.map(value => [value, normalized.includes(value)]));
    return NextResponse.json({
      ok: Object.values(checks).every(Boolean),
      transport: "supabase-signed-url",
      pdfBytes: pdfBytes.length, imageBytes: imageBytes.length, darkPixelCount,
      model: process.env.DOCUMENT_OCR_MODEL || "qwen-vl-ocr",
      recognizedCharacters: recognizedText.length, checks,
      recognizedText: recognizedText.slice(0, 2000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR_SMOKE_FAILED";
    return NextResponse.json({ ok: false, transport: "supabase-signed-url", error: message.replace(/[^A-Z0-9_-]/gi, "_").slice(0, 220) }, { status: 502 });
  } finally {
    await admin.storage.from("private-documents").remove([objectPath]).catch(() => undefined);
  }
}

export async function POST(request: Request) { return runSmoke(request); }
export async function GET(request: Request) { return runSmoke(request); }
