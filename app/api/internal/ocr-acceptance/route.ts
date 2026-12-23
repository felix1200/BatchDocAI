import { NextResponse } from "next/server";
import { createCanvas } from "@napi-rs/canvas";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestQwenOcr } from "@/lib/extraction/ocr";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const expected = process.env.OCR_PROVIDER_ACCEPTANCE_TOKEN;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!expected || supplied.length !== expected.length || supplied !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (process.env.DOCUMENT_OCR_ENABLED !== "true") {
    return NextResponse.json({ error: "OCR disabled" }, { status: 503 });
  }
  const canvas = createCanvas(1400, 900);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 1400, 900);
  ctx.fillStyle = "#111111";
  ctx.font = "bold 54px Arial"; ctx.fillText("BATCHDOC OCR ACCEPTANCE TEST", 90, 130);
  ctx.font = "32px Arial";
  ctx.fillText("INVOICE", 90, 230);
  ctx.fillText("Invoice Number: BD-OCR-2026-1223", 90, 320);
  ctx.fillText("Invoice Date: 2026-12-23", 90, 390);
  ctx.fillText("Currency: USD", 90, 460);
  ctx.fillText("Subtotal: 125.00", 90, 530);
  ctx.fillText("Tax: 10.00", 90, 600);
  ctx.font = "bold 38px Arial"; ctx.fillText("TOTAL DUE: USD 135.00", 90, 700);
  const image = await canvas.encode("png");
  const admin = createAdminClient();
  const path = "ocr-tmp/acceptance/" + crypto.randomUUID() + ".png";
  try {
    const { error: uploadError } = await admin.storage.from("private-documents").upload(path, Buffer.from(image), { contentType: "image/png", upsert: false });
    if (uploadError) throw new Error("TEMP_IMAGE_UPLOAD_FAILED");
    const { data, error: signError } = await admin.storage.from("private-documents").createSignedUrl(path, 240);
    if (signError || !data?.signedUrl) throw new Error("TEMP_IMAGE_SIGNING_FAILED");
    const text = await requestQwenOcr(data.signedUrl);
    const normalized = text.toLowerCase().replace(/\s+/g, " ");
    const checks = {
      marker: normalized.includes("batchdoc") && normalized.includes("acceptance"),
      invoiceNumber: normalized.includes("bd-ocr-2026-1223"),
      total: normalized.includes("135.00"),
      currency: normalized.includes("usd") || normalized.includes("$"),
    };
    return NextResponse.json({ ok: Object.values(checks).every(Boolean), providerCall: "success", model: process.env.DOCUMENT_OCR_MODEL, textLength: text.length, checks, recognizedText: text.slice(0, 3000) }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR_ACCEPTANCE_FAILED";
    return NextResponse.json({ ok: false, error: message.replace(/[^A-Za-z0-9_:-]/g, "_").slice(0, 200) }, { status: 502 });
  } finally {
    await admin.storage.from("private-documents").remove([path]).catch(() => undefined);
  }
}
