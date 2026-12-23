import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { renderPdfPageToPng } from "@/lib/extraction/pdf-render";
import { requestQwenOcr } from "@/lib/extraction/ocr";

export const runtime = "nodejs";
export const maxDuration = 60;
const TEST_FILE_ID = "648f96ce-b142-483e-b9ed-d47bcfee7ed2";

export async function GET(request: Request) {
  const expected = process.env.OCR_SMOKE_TEST_TOKEN || "";
  const supplied = new URL(request.url).searchParams.get("token") || "";
  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
  }

  const admin = createAdminClient();
  let tempPath: string | null = null;
  let renderedImageBytes = 0;
  try {
    const { data: file, error: fileError } = await admin.from("document_files")
      .select("id,storage_path,page_count,original_filename")
      .eq("id", TEST_FILE_ID).maybeSingle();
    if (fileError || !file || file.page_count < 1) throw new Error("TEST_FILE_NOT_FOUND");

    const { data: blob, error: downloadError } = await admin.storage.from("private-documents").download(file.storage_path);
    if (downloadError || !blob || blob.size <= 0 || blob.size > 30 * 1024 * 1024) throw new Error("TEST_PDF_DOWNLOAD_FAILED");

    const png = await renderPdfPageToPng(new Uint8Array(await blob.arrayBuffer()), 1);
    renderedImageBytes = png.length;
    if (!png.length || png.length > 20 * 1024 * 1024) throw new Error("TEST_PNG_SIZE_INVALID");

    tempPath = "ocr-tmp/smoke/" + crypto.randomUUID() + ".png";
    const { error: uploadError } = await admin.storage.from("private-documents").upload(
      tempPath, Buffer.from(png), { contentType: "image/png", upsert: false }
    );
    if (uploadError) throw new Error("TEST_TEMP_UPLOAD_FAILED_" + uploadError.message);

    const { data: signed, error: signedError } = await admin.storage.from("private-documents")
      .createSignedUrl(tempPath, 300);
    if (signedError || !signed?.signedUrl) throw new Error("TEST_SIGNED_URL_FAILED");

    const text = await requestQwenOcr(signed.signedUrl);
    return NextResponse.json({
      ok: Boolean(text.trim()),
      provider: "qwen-vl-ocr",
      renderedImageBytes,
      textChars: text.trim().length,
      hasInvoiceMarker: /invoice|inv\s*#/i.test(text),
      hasAmountMarker: /total|amount|\$|USD/i.test(text),
      retryCounterChanged: false,
      creditLedgerChanged: false,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "OCR_SMOKE_FAILED";
    return NextResponse.json({
      ok: false,
      error: message.replace(/[^A-Z0-9_]/gi, "_").slice(0, 180),
      renderedImageBytes,
      retryCounterChanged: false,
      creditLedgerChanged: false,
    }, { status: 502 });
  } finally {
    if (tempPath) await admin.storage.from("private-documents").remove([tempPath]);
  }
}
