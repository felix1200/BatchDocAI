import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;
const PAGES_PER_REQUEST = 10;
const MAX_FILE_BYTES = 30 * 1024 * 1024;

type Input = { jobId?: string; fileId?: string; startPage?: number; pageNumbers?: number[] };

function extractText(items: Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>) {
  let output = "";
  let previousY: number | null = null;
  for (const item of items) {
    const value = typeof item.str === "string" ? item.str.replace(/\s+/g, " ").trim() : "";
    if (!value) continue;
    const y = Array.isArray(item.transform) && typeof item.transform[5] === "number" ? item.transform[5] : null;
    if (output && y !== null && previousY !== null && Math.abs(y - previousY) > 2.5) {
      output = output.replace(/[ \t]+$/, "") + "\n";
    } else if (output && !output.endsWith("\n")) output += " ";
    output += value;
    if (item.hasEOL) output += "\n";
    if (y !== null) previousY = y;
  }
  return output.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

async function markPagesFailed(admin: ReturnType<typeof createAdminClient>, fileId: string, pageNumbers: number[]) {
  for (const pageNumber of pageNumbers) {
    await admin.from("document_pages").update({
      status: "failed",
      error_code: "text_extraction_failed",
      processed_at: new Date().toISOString(),
    }).eq("file_id", fileId).eq("page_number", pageNumber);
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: Input;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid extraction request." }, { status: 400 });
  }
  if (typeof body.jobId !== "string" || typeof body.fileId !== "string") {
    return NextResponse.json({ error: "A valid batch and file are required." }, { status: 400 });
  }

  const { data: job } = await supabase.from("document_jobs").select("id")
    .eq("id", body.jobId).eq("user_id", user.id).maybeSingle();
  if (!job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

  const { data: file } = await supabase.from("document_files")
    .select("id,storage_path,page_count,original_filename")
    .eq("id", body.fileId).eq("job_id", job.id).eq("user_id", user.id).maybeSingle();
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });

  let pageNumbers: number[];
  if (Array.isArray(body.pageNumbers)) {
    pageNumbers = body.pageNumbers;
    if (!pageNumbers.length || pageNumbers.length > PAGES_PER_REQUEST ||
      pageNumbers.some(n => !Number.isInteger(n) || n < 1 || n > file.page_count) ||
      new Set(pageNumbers).size !== pageNumbers.length) {
      return NextResponse.json({ error: "Choose between 1 and 10 unique valid page numbers." }, { status: 400 });
    }
  } else if (Number.isInteger(body.startPage) && (body.startPage as number) >= 1 && (body.startPage as number) <= file.page_count) {
    const startPage = body.startPage as number;
    pageNumbers = Array.from({ length: Math.min(PAGES_PER_REQUEST, file.page_count - startPage + 1) }, (_, i) => startPage + i);
  } else {
    return NextResponse.json({ error: "A valid starting page or page list is required." }, { status: 400 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Server-side document storage is not configured. Please contact support." }, { status: 503 });
  }

  // Reuse the per-file pre-AI processing lease so OCR, text extraction,
  // cancellation, deletion, and credit reservation cannot race each other.
  const lease = await admin.rpc("acquire_document_file_ocr_lease", {
    p_job_id: job.id,
    p_file_id: file.id,
    p_user_id: user.id,
  });
  if (lease.error || lease.data !== true) {
    return NextResponse.json({ error: "This batch is being finalized, deleted, or another text/OCR request is running. Refresh and try again." }, { status: 409 });
  }

  try {
  const { data: pdfBlob, error: downloadError } = await admin.storage.from("private-documents").download(file.storage_path);
  if (downloadError || !pdfBlob) {
    await markPagesFailed(admin, file.id, pageNumbers);
    return NextResponse.json({ error: "Could not read the private PDF. Please retry the failed pages." }, { status: 409 });
  }
  if (pdfBlob.size <= 0 || pdfBlob.size > MAX_FILE_BYTES) {
    await markPagesFailed(admin, file.id, pageNumbers);
    return NextResponse.json({ error: "The stored PDF is outside the allowed size limit." }, { status: 422 });
  }

  // pdfjs-dist's legacy build touches browser DOM globals at module load.
  // Text extraction does not render pages, so minimal stubs are sufficient in Node.
  // These globals are only compatibility placeholders for PDF.js in Node.
  // Cast through unknown so DOM lib constructor signatures do not constrain the stubs.
  const runtime = globalThis as unknown as {
    DOMMatrix?: unknown;
    ImageData?: unknown;
    Path2D?: unknown;
  };
  runtime.DOMMatrix ??= class DOMMatrixStub {};
  runtime.ImageData ??= class ImageDataStub {};
  runtime.Path2D ??= class Path2DStub {};

  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = getDocument({
    data: new Uint8Array(await pdfBlob.arrayBuffer()),
    useSystemFonts: true,
    stopAtErrors: true,
  });

  try {
    const pdf = await loadingTask.promise;
    if (pdf.numPages !== file.page_count) {
      await markPagesFailed(admin, file.id, pageNumbers);
      return NextResponse.json({ error: "The stored PDF page count changed. Please contact support." }, { status: 409 });
    }

    let textPages = 0;
    let emptyTextPages = 0;
    let skippedPages = 0;

    for (const pageNumber of pageNumbers) {
      try {
        const { data: existingPage } = await admin.from("document_pages")
          .select("extracted_text").eq("file_id", file.id).eq("page_number", pageNumber).maybeSingle();
        if (existingPage?.extracted_text?.trim()) {
          skippedPages++;
          continue;
        }

        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        const text = extractText(content.items as Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>);
        if (text) textPages++;
        else emptyTextPages++;

        const { data: updated, error: updateError } = await admin.from("document_pages")
          .update({
            status: "completed",
            extracted_text: text,
            text_source: "pdf_text",
            error_code: null,
            processed_at: new Date().toISOString(),
          })
          .eq("file_id", file.id).eq("page_number", pageNumber)
          .select("id").maybeSingle();

        page.cleanup();
        if (updateError || !updated) {
          await markPagesFailed(admin, file.id, [pageNumber]);
          return NextResponse.json({ error: "Could not save extracted page text. Please retry this page.", pageNumber }, { status: 500 });
        }
      } catch {
        await markPagesFailed(admin, file.id, [pageNumber]);
        return NextResponse.json({ error: "This PDF page could not be parsed. Please retry this page.", pageNumber }, { status: 422 });
      }
    }

    return NextResponse.json({
      fileId: file.id,
      fileName: file.original_filename,
      pageNumbers,
      processedPages: pageNumbers.length - skippedPages,
      textPages,
      emptyTextPages,
      skippedPages,
      message: emptyTextPages
        ? "Some pages contain no selectable text. They may be scanned images and need OCR."
        : "Text extraction completed for this page range.",
    });
  } catch (error) {
    console.error("[pdf-text-extraction] PDF load failed", error);
    await markPagesFailed(admin, file.id, pageNumbers);
    return NextResponse.json({
      error: "This PDF could not be parsed for text. The file may be damaged or use unsupported encoding.",
    }, { status: 422 });
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
  } finally {
    await admin.from("document_files").update({ ocr_processing_started_at: null }).eq("id", file.id);
  }
}
