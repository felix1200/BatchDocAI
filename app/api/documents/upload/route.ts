import { NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { createClient } from "@/lib/supabase/server";
import { detectDocumentType, MAX_FILE_BYTES, MAX_FILES_PER_BATCH, MAX_PAGES_PER_BATCH, MAX_PAGES_PER_FILE } from "@/lib/document-types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const form = await request.formData();
  const files = form.getAll("files").filter((item): item is File => item instanceof File);
  if (!files.length) return NextResponse.json({ error: "Choose at least one PDF." }, { status: 400 });
  if (files.length > MAX_FILES_PER_BATCH) return NextResponse.json({ error: `A batch can contain at most ${MAX_FILES_PER_BATCH} files.` }, { status: 400 });

  const parsed: { file: File; pages: number; bytes: Uint8Array }[] = [];
  let totalPages = 0;
  for (const file of files) {
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) return NextResponse.json({ error: `${file.name}: file must be between 1 byte and 30 MB.` }, { status: 400 });
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return NextResponse.json({ error: `${file.name}: only PDF files are supported.` }, { status: 400 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (new TextDecoder().decode(bytes.slice(0,5)) !== "%PDF-") return NextResponse.json({ error: `${file.name}: invalid PDF file.` }, { status: 400 });
    let pages = 0;
    try { pages = (await PDFDocument.load(bytes, { ignoreEncryption: false })).getPageCount(); }
    catch { return NextResponse.json({ error: `${file.name}: unreadable or password-protected PDF.` }, { status: 400 }); }
    if (pages < 1 || pages > MAX_PAGES_PER_FILE) return NextResponse.json({ error: `${file.name}: PDF must contain 1–100 pages.` }, { status: 400 });
    totalPages += pages;
    if (totalPages > MAX_PAGES_PER_BATCH) return NextResponse.json({ error: "A batch can contain at most 500 pages." }, { status: 400 });
    parsed.push({ file, pages, bytes });
  }

  const { data: job, error: jobError } = await supabase.from("document_jobs").insert({
    user_id: user.id, status: "draft", total_files: parsed.length, total_pages: totalPages, estimated_credits: totalPages
  }).select("id").single();
  if (jobError || !job) return NextResponse.json({ error: jobError?.message || "Could not create batch." }, { status: 500 });

  const uploadedPaths: string[] = [];
  try {
    for (const item of parsed) {
      const safeName = item.file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0,120);
      const path = `${user.id}/${job.id}/${crypto.randomUUID()}-${safeName}`;
      const { error } = await supabase.storage.from("private-documents").upload(path, item.bytes, { contentType:"application/pdf", upsert:false });
      if (error) throw new Error(`Storage upload failed for ${item.file.name}: ${error.message}`);
      uploadedPaths.push(path);
      const { data: dbFile, error: fileError } = await supabase.from("document_files").insert({
        job_id: job.id, user_id: user.id, original_filename: item.file.name, storage_path: path,
        file_size: item.file.size, page_count: item.pages, document_type: detectDocumentType(item.file.name), status: "uploaded"
      }).select("id").single();
      if (fileError || !dbFile) throw new Error(fileError?.message || "Could not save document record.");
      const pageRows = Array.from({length:item.pages},(_,i)=>({file_id:dbFile.id,page_number:i+1,status:"queued"}));
      const { error: pagesError } = await supabase.from("document_pages").insert(pageRows);
      if (pagesError) throw new Error(pagesError.message);
    }
    const { error: updateError } = await supabase.from("document_jobs").update({status:"uploaded"}).eq("id",job.id).eq("user_id",user.id);
    if (updateError) throw new Error(updateError.message);
  } catch (error) {
    await supabase.storage.from("private-documents").remove(uploadedPaths);
    await supabase.from("document_jobs").delete().eq("id",job.id).eq("user_id",user.id);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Upload failed." }, { status: 500 });
  }

  return NextResponse.json({ jobId:job.id, totalFiles:parsed.length, totalPages, estimatedCredits:totalPages, status:"uploaded" });
}
