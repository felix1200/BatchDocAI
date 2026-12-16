import { NextResponse } from "next/server";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const PAGES_PER_REQUEST = 10;

type Input = { jobId?: string; fileId?: string; startPage?: number };

function extractText(items: Array<{ str?: string; hasEOL?: boolean; transform?: number[] }>) {
  let output = "";
  let previousY: number | null = null;
  for (const item of items) {
    const value = typeof item.str === "string" ? item.str.replace(/\s+/g, " ").trim() : "";
    if (!value) continue;
    const y = Array.isArray(item.transform) && typeof item.transform[5] === "number"
      ? item.transform[5]
      : null;
    if (output && y !== null && previousY !== null && Math.abs(y - previousY) > 2.5) {
      output = output.replace(/[ \t]+$/, "") + "\n";
    } else if (output && !output.endsWith("\n")) {
      output += " ";
    }
    output += value;
    if (item.hasEOL) output += "\n";
    if (y !== null) previousY = y;
  }
  return output.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: Input;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid extraction request." }, { status: 400 });
  }

  if (
    typeof body.jobId !== "string" ||
    typeof body.fileId !== "string" ||
    !Number.isInteger(body.startPage) ||
    (body.startPage as number) < 1
  ) {
    return NextResponse.json({ error: "A valid batch, file, and starting page are required." }, { status: 400 });
  }

  const { data: job } = await supabase.from("document_jobs")
    .select("id")
    .eq("id", body.jobId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

  const { data: file } = await supabase.from("document_files")
    .select("id,storage_path,page_count,original_filename")
    .eq("id", body.fileId)
    .eq("job_id", job.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });

  const startPage = body.startPage as number;
  if (startPage > file.page_count) {
    return NextResponse.json({ error: "Starting page is outside this PDF." }, { status: 400 });
  }

  const { data: pdfBlob, error: downloadError } = await supabase.storage
    .from("private-documents")
    .download(file.storage_path);
  if (downloadError || !pdfBlob) {
    return NextResponse.json({ error: "Could not read the private PDF. Please retry." }, { status: 409 });
  }
  if (pdfBlob.size <= 0 || pdfBlob.size > 30 * 1024 * 1024) {
    return NextResponse.json({ error: "The stored PDF is outside the allowed size limit." }, { status: 422 });
  }

  const loadingTask = getDocument({
    data: new Uint8Array(await pdfBlob.arrayBuffer()),
    useSystemFonts: true,
    stopAtErrors: true,
  });

  let pdf;
  try {
    pdf = await loadingTask.promise;
    if (pdf.numPages !== file.page_count) {
      return NextResponse.json({ error: "The stored PDF page count changed. Please contact support." }, { status: 409 });
    }

    const endPage = Math.min(startPage + PAGES_PER_REQUEST - 1, file.page_count);
    let textPages = 0;
    let emptyTextPages = 0;

    for (let pageNumber = startPage; pageNumber <= endPage; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = extractText(content.items as Array<{ str?: string; hasEOL?: boolean }>);
      if (text) textPages++;
      else emptyTextPages++;

      const { data: updated, error: updateError } = await supabase.from("document_pages")
        .update({
          status: "completed",
          extracted_text: text,
          error_code: null,
          processed_at: new Date().toISOString(),
        })
        .eq("file_id", file.id)
        .eq("page_number", pageNumber)
        .select("id")
        .maybeSingle();

      if (updateError || !updated) {
        return NextResponse.json({
          error: "Could not save extracted page text. Please retry this page range.",
          pageNumber,
        }, { status: 500 });
      }
      page.cleanup();
    }

    return NextResponse.json({
      fileId: file.id,
      fileName: file.original_filename,
      startPage,
      endPage,
      nextPage: endPage < file.page_count ? endPage + 1 : null,
      processedPages: endPage - startPage + 1,
      textPages,
      emptyTextPages,
      message: emptyTextPages
        ? "Some pages contain no selectable text. They may be scanned images and need OCR."
        : "Text extraction completed for this page range.",
    });
  } catch {
    return NextResponse.json({
      error: "This PDF could not be parsed for text. The file may be damaged or use unsupported encoding.",
    }, { status: 422 });
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}
