import { NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestQwenOcr } from "@/lib/extraction/ocr";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_OCR_ATTEMPTS = 3;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 300;

type Input = { jobId?: string; fileId?: string };

function safeErrorCode(error: unknown) {
  const message = error instanceof Error ? error.message : "OCR_FAILED";
  return message.replace(/[^A-Z0-9_]/gi, "_").slice(0, 100) || "OCR_FAILED";
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  if (process.env.DOCUMENT_OCR_ENABLED !== "true") {
    return NextResponse.json({ error: "Scanned-document OCR is not configured." }, { status: 503 });
  }

  let body: Input;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid OCR request." }, { status: 400 });
  }
  if (typeof body.jobId !== "string" || typeof body.fileId !== "string") {
    return NextResponse.json({ error: "A valid batch and file are required." }, { status: 400 });
  }

  let admin;
  try { admin = createAdminClient(); } catch {
    return NextResponse.json({ error: "Document storage is not configured." }, { status: 503 });
  }

  const { data: job } = await admin.from("document_jobs").select("id")
    .eq("id", body.jobId).eq("user_id", user.id).maybeSingle();
  if (!job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

  const { data: file } = await admin.from("document_files")
    .select("id,storage_path,page_count,original_filename")
    .eq("id", body.fileId).eq("job_id", job.id).eq("user_id", user.id).maybeSingle();
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });

  const now = new Date();
  const staleBefore = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const lease = await admin.from("document_files")
    .update({ ocr_processing_started_at: now.toISOString() })
    .eq("id", file.id)
    .or("ocr_processing_started_at.is.null,ocr_processing_started_at.lt." + staleBefore)
    .select("id").maybeSingle();
  if (lease.error || !lease.data) {
    return NextResponse.json({ error: "OCR is already running for this file. Wait a moment and refresh." }, { status: 409 });
  }

  let activePageIds: string[] = [];
  let temporaryOcrPath: string | null = null;
  try {
    const { data: pages, error: pageReadError } = await admin.from("document_pages")
      .select("id,page_number,extracted_text,ocr_attempts")
      .eq("file_id", file.id).order("page_number", { ascending: true });
    if (pageReadError || !pages || pages.length !== file.page_count) {
      return NextResponse.json({ error: "Could not verify the document pages." }, { status: 409 });
    }

    const missing = pages.filter(page =>
      !page.extracted_text?.trim() && (page.ocr_attempts || 0) < MAX_OCR_ATTEMPTS
    );
    const blockedBefore = pages.filter(page =>
      !page.extracted_text?.trim() && (page.ocr_attempts || 0) >= MAX_OCR_ATTEMPTS
    ).length;
    if (!missing.length) {
      return NextResponse.json({
        done: true, processedPages: 0, remainingPages: 0, blockedPages: blockedBefore,
        message: blockedBefore ? "Some pages reached the OCR retry limit and need manual review." : "All pages already contain text.",
      });
    }

    // Qwen returns a document-level OCR result, not a guaranteed page-indexed array.
    // Send one source page per request so the result can never be assigned to the wrong page.
    const selected = missing.slice(0, 1);
    const page = selected[0];
    activePageIds = [page.id];

    const { data: pdfBlob, error: downloadError } = await admin.storage.from("private-documents").download(file.storage_path);
    if (downloadError || !pdfBlob || pdfBlob.size <= 0 || pdfBlob.size > MAX_FILE_BYTES) {
      throw new Error("PRIVATE_PDF_DOWNLOAD_FAILED");
    }

    const sourcePdf = await PDFDocument.load(await pdfBlob.arrayBuffer(), { ignoreEncryption: false });
    if (sourcePdf.getPageCount() !== file.page_count) throw new Error("PDF_PAGE_COUNT_MISMATCH");
    const singlePagePdf = await PDFDocument.create();
    const [copiedPage] = await singlePagePdf.copyPages(sourcePdf, [page.page_number - 1]);
    singlePagePdf.addPage(copiedPage);
    const pageBytes = await singlePagePdf.save({ useObjectStreams: false });

    const { error: attemptError } = await admin.from("document_pages").update({
      ocr_attempts: (page.ocr_attempts || 0) + 1,
      ocr_error_code: null,
    }).eq("id", page.id);
    if (attemptError) throw new Error("OCR_ATTEMPT_SAVE_FAILED");

    temporaryOcrPath = "ocr-tmp/" + user.id + "/" + job.id + "/" + file.id + "/" + crypto.randomUUID() + ".pdf";
    const { error: uploadError } = await admin.storage.from("private-documents").upload(
      temporaryOcrPath,
      Buffer.from(pageBytes),
      { contentType: "application/pdf", upsert: false },
    );
    if (uploadError) throw new Error("OCR_TEMP_UPLOAD_FAILED");

    const { data: signed, error: signedUrlError } = await admin.storage.from("private-documents")
      .createSignedUrl(temporaryOcrPath, SIGNED_URL_TTL_SECONDS);
    if (signedUrlError || !signed?.signedUrl) throw new Error("OCR_SIGNED_URL_FAILED");

    const recognizedText = await requestQwenOcr(signed.signedUrl);
    const processedAt = new Date().toISOString();
    let completedPages = 0;
    let failedPages = 0;

    if (!recognizedText.trim()) {
      failedPages++;
      const { error } = await admin.from("document_pages").update({
        status: "failed",
        error_code: "ocr_no_text",
        ocr_error_code: "OCR_NO_TEXT",
        ocr_processed_at: processedAt,
        processed_at: processedAt,
      }).eq("id", page.id);
      if (error) throw new Error("OCR_PAGE_SAVE_FAILED");
    } else {
      const { error } = await admin.from("document_pages").update({
        status: "completed",
        extracted_text: recognizedText.slice(0, 200_000),
        text_source: "ocr",
        error_code: null,
        ocr_error_code: null,
        ocr_processed_at: processedAt,
        processed_at: processedAt,
      }).eq("id", page.id);
      if (error) throw new Error("OCR_PAGE_SAVE_FAILED");
      completedPages++;
    }

    const { data: afterPages } = await admin.from("document_pages")
      .select("extracted_text,ocr_attempts").eq("file_id", file.id);
    const remainingPages = (afterPages || []).filter(item =>
      !item.extracted_text?.trim() && (item.ocr_attempts || 0) < MAX_OCR_ATTEMPTS
    ).length;
    const blockedPages = (afterPages || []).filter(item =>
      !item.extracted_text?.trim() && (item.ocr_attempts || 0) >= MAX_OCR_ATTEMPTS
    ).length;

    await admin.from("document_processing_events").insert({
      job_id: job.id,
      file_id: file.id,
      event_type: "ocr_page_completed",
      event_data: {
        requested_pages: 1,
        source_page_number: page.page_number,
        completed_pages: completedPages,
        failed_pages: failedPages,
        provider: "qwen3.5-ocr",
      },
    });

    return NextResponse.json({
      done: remainingPages === 0,
      processedPages: completedPages,
      failedPages,
      remainingPages,
      blockedPages,
      fileName: file.original_filename,
      message: failedPages
        ? "OCR returned no readable text for this page. Retry later or review the PDF manually."
        : "OCR text was saved and is ready for AI field extraction.",
    });
  } catch (error) {
    const code = safeErrorCode(error);
    if (activePageIds.length) {
      await admin.from("document_pages").update({
        ocr_error_code: code,
        ocr_processed_at: new Date().toISOString(),
      }).in("id", activePageIds);
    }
    return NextResponse.json({
      error: "OCR could not process this PDF page. You can retry; no credits were charged.",
      code,
    }, { status: 502 });
  } finally {
    try {
      if (temporaryOcrPath) {
        await admin.storage.from("private-documents").remove([temporaryOcrPath]);
      }
    } finally {
      await admin.from("document_files").update({ ocr_processing_started_at: null }).eq("id", file.id);
    }
  }
}
