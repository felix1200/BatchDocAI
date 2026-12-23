import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { renderPdfPageToPng } from "@/lib/extraction/pdf-render";
import { createAdminClient } from "@/lib/supabase/admin";
import { getOcrConfiguration } from "@/lib/extraction/ocr";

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
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const black = rgb(0.05, 0.05, 0.05);
  page.drawText("BATCHDOC OCR ACCEPTANCE TEST", { x: 48, y: 710, size: 24, font: bold, color: black });
  page.drawText("INVOICE", { x: 48, y: 635, size: 22, font: bold, color: black });
  page.drawText("Invoice Number: BD-OCR-2026-1223", { x: 48, y: 560, size: 18, font: regular, color: black });
  page.drawText("Invoice Date: 2026-12-23", { x: 48, y: 505, size: 18, font: regular, color: black });
  page.drawText("Currency: USD", { x: 48, y: 450, size: 18, font: regular, color: black });
  page.drawText("Subtotal: 125.00", { x: 48, y: 395, size: 18, font: regular, color: black });
  page.drawText("Tax: 10.00", { x: 48, y: 340, size: 18, font: regular, color: black });
  page.drawText("TOTAL DUE: USD 135.00", { x: 48, y: 250, size: 24, font: bold, color: black });
  const pdfBytes = await pdf.save();
  const image = await renderPdfPageToPng(new Uint8Array(pdfBytes), 1);
  const admin = createAdminClient();
  const path = "ocr-tmp/acceptance/" + crypto.randomUUID() + ".png";
  try {
    const { error: uploadError } = await admin.storage.from("private-documents").upload(path, image, { contentType: "image/png", upsert: false });
    if (uploadError) throw new Error("TEMP_IMAGE_UPLOAD_FAILED");
    const { data, error: signError } = await admin.storage.from("private-documents").createSignedUrl(path, 240);
    if (signError || !data?.signedUrl) throw new Error("TEMP_IMAGE_SIGNING_FAILED");
    const config = getOcrConfiguration();
    if (!config) throw new Error("OCR_CONFIGURATION_MISSING");
    const referenceResponse = await fetch(config.endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: "user", content: [
          { type: "image_url", image_url: { url: "https://img.alicdn.com/imgextra/i2/O1CN01ktT8451iQutqReELT_!!6000000004408-0-tps-689-487.jpg" }, min_pixels: 3072, max_pixels: 8388608 },
        ] }],
      }),
      signal: AbortSignal.timeout(50000),
    });
    const referenceRaw = await referenceResponse.text();
    let referencePayload: unknown = null;
    try { referencePayload = JSON.parse(referenceRaw) as unknown; } catch {}
    const referenceRoot = referencePayload && typeof referencePayload === "object" ? referencePayload as Record<string, unknown> : {};
    const referenceChoices = Array.isArray(referenceRoot.choices) ? referenceRoot.choices : [];
    const referenceMessage = referenceChoices[0] && typeof referenceChoices[0] === "object"
      ? ((referenceChoices[0] as Record<string, unknown>).message as Record<string, unknown> | undefined) ?? {}
      : {};
    const providerResponse = await fetch(config.endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + config.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        max_tokens: 8192,
        messages: [{ role: "user", content: [
          { type: "image_url", image_url: { url: data.signedUrl }, min_pixels: 3072, max_pixels: 8388608 },
        ] }],
      }),
      signal: AbortSignal.timeout(50000),
    });
    const raw = await providerResponse.text();
    let payload: unknown = null;
    try { payload = JSON.parse(raw) as unknown; } catch {}
    const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
    const choices = Array.isArray(root.choices) ? root.choices : [];
    const firstChoice = choices[0] && typeof choices[0] === "object" ? choices[0] as Record<string, unknown> : {};
    const message = firstChoice.message && typeof firstChoice.message === "object" ? firstChoice.message as Record<string, unknown> : {};
    const contentValue = message.content;
    const ocrResultValue = message.ocr_result;
    if (!providerResponse.ok) {
      return NextResponse.json({ ok: false, httpStatus: providerResponse.status, responsePreview: raw.slice(0, 2500) }, { status: 502 });
    }
    return NextResponse.json({
      ok: true,
      providerCall: "http_200",
      model: config.model,
      referenceSampleHttpStatus: referenceResponse.status,
      referenceSampleContentPreview: typeof referenceMessage.content === "string" ? referenceMessage.content.slice(0, 1500) : JSON.stringify(referenceMessage.content ?? null).slice(0, 1500),
      referenceSampleOcrResult: JSON.stringify(referenceMessage.ocr_result ?? null).slice(0, 1500),
      referenceSampleUsage: referenceRoot.usage ?? null,
      topLevelKeys: Object.keys(root),
      choicesType: Array.isArray(root.choices) ? "array" : typeof root.choices,
      choiceCount: choices.length,
      firstChoiceKeys: firstChoice && typeof firstChoice === "object" ? Object.keys(firstChoice) : [],
      messageKeys: message && typeof message === "object" ? Object.keys(message) : [],
      contentType: typeof contentValue,
      contentPreview: typeof contentValue === "string" ? contentValue.slice(0, 2500) : JSON.stringify(contentValue ?? null).slice(0, 1000),
      ocrResultType: Array.isArray(ocrResultValue) ? "array" : typeof ocrResultValue,
      ocrResultKeys: ocrResultValue && typeof ocrResultValue === "object" ? Object.keys(ocrResultValue as Record<string, unknown>) : [],
      ocrResultPreview: typeof ocrResultValue === "string" ? ocrResultValue.slice(0, 2500) : JSON.stringify(ocrResultValue ?? null).slice(0, 3500),
      generatedImageBase64: Buffer.from(image).toString("base64"),
      finishReason: firstChoice.finish_reason ?? null,
      usage: root.usage ?? null,
    }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR_ACCEPTANCE_FAILED";
    return NextResponse.json({ ok: false, error: message.replace(/[^A-Za-z0-9_:-]/g, "_").slice(0, 200) }, { status: 502 });
  } finally {
    await admin.storage.from("private-documents").remove([path]).catch(() => undefined);
  }
}
