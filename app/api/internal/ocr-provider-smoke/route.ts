import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createCanvas } from "@napi-rs/canvas";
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

  const canvas = createCanvas(1600, 1000);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 1600, 1000);
  ctx.fillStyle = "#000000";
  ctx.font = "bold 64px Arial";
  ctx.fillText("OCR PROVIDER SMOKE TEST", 90, 150);
  ctx.font = "42px Arial";
  ctx.fillText("Invoice Number: SMOKE-2026-1223", 90, 300);
  ctx.fillText("Invoice Date: 2026-12-23", 90, 390);
  ctx.fillText("Currency: USD", 90, 480);
  ctx.fillText("Subtotal: 125.00", 90, 570);
  ctx.fillText("Tax: 10.00", 90, 660);
  ctx.font = "bold 48px Arial";
  ctx.fillText("Total Due: USD 135.00", 90, 790);

  const pixels = ctx.getImageData(0, 0, 1600, 1000).data;
  let darkPixelCount = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i] < 80 && pixels[i + 1] < 80 && pixels[i + 2] < 80) darkPixelCount++;
  }
  const imageBytes = await canvas.encode("png");
  const dataUrl = "data:image/png;base64," + Buffer.from(imageBytes).toString("base64");
  try {
    const recognizedText = await requestQwenOcr(dataUrl);
    const normalized = recognizedText.replace(/\\s+/g, " ").trim();
    const required = ["SMOKE-2026-1223", "125.00", "135.00"];
    const checks = Object.fromEntries(required.map(value => [value, normalized.includes(value)]));
    return NextResponse.json({
      ok: Object.values(checks).every(Boolean),
      transport: "base64-data-url",
      imageBytes: imageBytes.length,\n      darkPixelCount,
      model: process.env.DOCUMENT_OCR_MODEL || "qwen-vl-ocr",
      recognizedCharacters: recognizedText.length,
      checks,
      recognizedText: recognizedText.slice(0, 2000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR_SMOKE_FAILED";
    return NextResponse.json({ ok: false, transport: "base64-data-url", imageBytes: imageBytes.length, error: message.replace(/[^A-Z0-9_-]/gi, "_").slice(0, 220) }, { status: 502 });
  }
}

export async function POST(request: Request) { return runSmoke(request); }
export async function GET(request: Request) { return runSmoke(request); }
