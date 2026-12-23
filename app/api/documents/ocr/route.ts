import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestQwenOcr } from "@/lib/extraction/ocr";
import { renderPdfPageToPng } from "@/lib/extraction/pdf-render";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_OCR_ATTEMPTS = 3;
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const SIGNED_URL_TTL_SECONDS = 300;

type Input = { jobId?: string; fileId?: string };

function safeErrorCode(error: unknown) {
  const message = error instanceof Error ? error.message : "OCR_FAILED";
  return message.replace(/[^A-Z0-9_]/gi, "_").slice(0, 140) || "OCR_FAILED";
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

  const lease = await admin.rpc("acquire_document_file_ocr_lease", {
    p_job_id: job.id,
    p_file_id: file.id,
    p_user_id: user.id,
  });
  if (lease.error || lease.data !== true) {
    return NextResponse.json({ error: "This batch is being deleted, is no longer upload-ready, or OCR is already running. Refresh and try again." }, { status: 409 });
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

    // Process one page at a time so OCR output can never be assigned to the wrong page.
    const page = missing[0];
    activePageIds = [page.id];

    const { data: pdfBlob, error: downloadError } = await admin.storage.from("private-documents").download(file.storage_path);
    if (downloadError || !pdfBlob || pdfBlob.size <= 0 || pdfBlob.size > MAX_FILE_BYTES) {
      throw new Error("PRIVATE_PDF_DOWNLOAD_FAILED");
    }

    const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer());
    const imageBytes = await renderPdfPageToPng(pdfBytes, page.page_number);
    if (!imageBytes.length || imageBytes.length > 20 * 1024 * 1024) {
      throw new Error("OCR_PAGE_IMAGE_SIZE_INVALID");
    }

    temporaryOcrPath = "ocr-tmp/" + user.id + "/" + job.id + "/" + file.id + "/" + crypto.randomUUID() + ".png";
    const { error: uploadError } = await admin.storage.from("private-documents").upload(
      temporaryOcrPath,
      Buffer.from(imageBytes),
      { contentType: "image/png", upsert: false },
    );
    if (uploadError) throw new Error("OCR_TEMP_UPLOAD_FAILED");

    const { data: signed, error: signedUrlError } = await admin.storage.from("private-documents")
      .createSignedUrl(temporaryOcrPath, SIGNED_URL_TTL_SECONDS);
    if (signedUrlError || !signed?.signedUrl) throw new Error("OCR_SIGNED_URL_FAILED");

    // Count only a real provider attempt; local PDF rendering/upload failures do not consume retries.
    const { error: attemptError } = await admin.from("document_pages").update({
      ocr_attempts: (page.ocr_attempts || 0) + 1,
      ocr_error_code: null,
    }).eq("id", page.id);
    if (attemptError) throw new Error("OCR_ATTEMPT_SAVE_FAILED");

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
        provider: "qwen-vl-ocr",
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
