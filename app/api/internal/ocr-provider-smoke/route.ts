import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import sharp from "sharp";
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

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000">
    <rect width="1600" height="1000" fill="#ffffff"/>
    <g fill="#000000" font-family="DejaVu Sans, Arial, sans-serif">
      <text x="90" y="150" font-size="64" font-weight="bold">OCR PROVIDER SMOKE TEST</text>
      <text x="90" y="300" font-size="42">Invoice Number: SMOKE-2026-1223</text>
      <text x="90" y="390" font-size="42">Invoice Date: 2026-12-23</text>
      <text x="90" y="480" font-size="42">Currency: USD</text>
      <text x="90" y="570" font-size="42">Subtotal: 125.00</text>
      <text x="90" y="660" font-size="42">Tax: 10.00</text>
      <text x="90" y="790" font-size="48" font-weight="bold">Total Due: USD 135.00</text>
    </g>
  </svg>`;
  const imageBytes = await sharp(Buffer.from(svg)).png().toBuffer();
  const { data: pixels, info } = await sharp(imageBytes).raw().toBuffer({ resolveWithObject: true });
  let darkPixelCount = 0;
  for (let i = 0; i < pixels.length; i += info.channels) {
    if (pixels[i] < 80 && pixels[i + 1] < 80 && pixels[i + 2] < 80) darkPixelCount++;
  }
  if (darkPixelCount < 1000) {
    return NextResponse.json({ ok: false, error: "SMOKE_IMAGE_RENDERED_BLANK", imageBytes: imageBytes.length, darkPixelCount }, { status: 500 });
  }

  try {
    const dataUrl = "data:image/png;base64," + imageBytes.toString("base64");
    const recognizedText = await requestQwenOcr(dataUrl);
    const normalized = recognizedText.replace(/\\s+/g, " ").trim();
    const required = ["SMOKE-2026-1223", "125.00", "135.00"];
    const checks = Object.fromEntries(required.map(value => [value, normalized.includes(value)]));
    return NextResponse.json({
      ok: Object.values(checks).every(Boolean),
      transport: "base64-data-url",
      imageBytes: imageBytes.length,
      darkPixelCount,
      model: process.env.DOCUMENT_OCR_MODEL || "qwen-vl-ocr",
      recognizedCharacters: recognizedText.length,
      checks,
      recognizedText: recognizedText.slice(0, 2000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR_SMOKE_FAILED";
    return NextResponse.json({ ok: false, transport: "base64-data-url", imageBytes: imageBytes.length, darkPixelCount, error: message.replace(/[^A-Z0-9_-]/gi, "_").slice(0, 220) }, { status: 502 });
  }
}

export async function POST(request: Request) { return runSmoke(request); }
export async function GET(request: Request) { return runSmoke(request); }
