import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createAdminClient } from "@/lib/supabase/admin";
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

  if (process.env.DOCUMENT_OCR_ENABLED !== "true") {
    return NextResponse.json({ ok: false, error: "OCR_DISABLED" }, { status: 503 });
  }

  const admin = createAdminClient();
  let tempPath: string | null = null;
  try {
    const { data: file, error: fileError } = await admin.from("document_files")
      .select("id,storage_path,page_count,original_filename")
      .eq("id", TEST_FILE_ID).maybeSingle();
    if (fileError || !file || file.page_count < 1) throw new Error("TEST_FILE_NOT_FOUND");

    const { data: blob, error: downloadError } = await admin.storage.from("private-documents").download(file.storage_path);
    if (downloadError || !blob || blob.size <= 0 || blob.size > 30 * 1024 * 1024) throw new Error("TEST_PDF_DOWNLOAD_FAILED");

    const source = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: false });
    const single = await PDFDocument.create();
    const [page] = await single.copyPages(source, [0]);
    single.addPage(page);
    const bytes = await single.save({ useObjectStreams: false });

    tempPath = "ocr-tmp/smoke/" + crypto.randomUUID() + ".pdf";
    const { error: uploadError } = await admin.storage.from("private-documents").upload(
      tempPath, Buffer.from(bytes), { contentType: "application/pdf", upsert: false }
    );
    if (uploadError) throw new Error("TEST_TEMP_UPLOAD_FAILED");

    const { data: signed, error: signedError } = await admin.storage.from("private-documents")
      .createSignedUrl(tempPath, 300);
    if (signedError || !signed?.signedUrl) throw new Error("TEST_SIGNED_URL_FAILED");

    const text = await requestQwenOcr(signed.signedUrl);
    return NextResponse.json({
      ok: Boolean(text.trim()),
      provider: "qwen3.5-ocr",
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
      error: message.replace(/[^A-Z0-9_]/gi, "_").slice(0, 100),
      retryCounterChanged: false,
      creditLedgerChanged: false,
    }, { status: 502 });
  } finally {
    if (tempPath) await admin.storage.from("private-documents").remove([tempPath]);
  }
}
