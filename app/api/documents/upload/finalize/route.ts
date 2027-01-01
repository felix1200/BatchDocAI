import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOCUMENT_TYPES, detectDocumentType, MAX_FILE_BYTES, MAX_FILES_PER_BATCH, MAX_PAGES_PER_BATCH, MAX_PAGES_PER_FILE, type DocumentType } from "@/lib/document-types";

export const runtime = "nodejs";
export const maxDuration = 60;

type FinalFile = { name: string; size: number; pageCount: number; path: string; documentType?: DocumentType; hash?: string };

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { jobId?: string; files?: FinalFile[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid finalize request." }, { status: 400 });
  }

  if (!body.jobId || !Array.isArray(body.files) || !body.files.length || body.files.length > MAX_FILES_PER_BATCH) {
    return NextResponse.json({ error: "Invalid batch details." }, { status: 400 });
  }

  let admin;
  try { admin = createAdminClient(); } catch {
    return NextResponse.json({ error: "Secure batch coordination is not configured." }, { status: 503 });
  }
  const { data: lockResult, error: lockError } = await admin.rpc("acquire_document_job_finalization_lock", {
    p_job_id: body.jobId,
    p_user_id: user.id,
  });
  if (lockError) return NextResponse.json({ error: "Could not safely lock this upload for finalization." }, { status: 500 });
  if (lockResult === "not_found") return NextResponse.json({ error: "Batch not found." }, { status: 404 });
  if (lockResult === "deleting") return NextResponse.json({ error: "This upload is being cancelled or deleted. Refresh and try again." }, { status: 409 });
  if (lockResult === "already_finalizing") return NextResponse.json({ error: "This upload is already being finalized. Wait a moment and refresh." }, { status: 409 });
  if (lockResult !== "acquired") return NextResponse.json({ error: "Only an unprocessed upload can be finalized." }, { status: 409 });

  try {
  const { data: job, error: jobError } = await supabase.from("document_jobs")
    .select("id,total_files,total_pages,status")
    .eq("id", body.jobId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (jobError || !job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
  if (job.status !== "uploaded" || job.total_files !== body.files.length) {
    return NextResponse.json({ error: "Batch state does not match uploaded files." }, { status: 409 });
  }

  let pageSum = 0;
  const seenPaths = new Set<string>();
  const verifiedHashes = new Map<string, string>();
  for (const file of body.files) {
    if (
      !file ||
      typeof file.name !== "string" ||
      typeof file.path !== "string" ||
      (file.documentType !== undefined && !DOCUMENT_TYPES.includes(file.documentType)) ||
      (file.hash !== undefined && (typeof file.hash !== "string" || !/^[a-f0-9]{64}$/i.test(file.hash))) ||
      !Number.isInteger(file.size) ||
      !Number.isInteger(file.pageCount)
    ) {
      return NextResponse.json({ error: "Invalid file metadata." }, { status: 400 });
    }

    if (file.size <= 0 || file.size > MAX_FILE_BYTES || file.pageCount < 1 || file.pageCount > MAX_PAGES_PER_FILE) {
      return NextResponse.json({ error: `${file.name}: file size or page count is outside allowed limits.` }, { status: 400 });
    }

    const pathParts = file.path.split("/");
    if (
      pathParts.length !== 3 ||
      pathParts[0] !== user.id ||
      pathParts[1] !== job.id ||
      !pathParts[2] ||
      !pathParts[2].toLowerCase().endsWith(".pdf")
    ) {
      return NextResponse.json({ error: "Invalid storage path." }, { status: 400 });
    }

    if (seenPaths.has(file.path)) {
      return NextResponse.json({ error: "Duplicate storage path in upload batch." }, { status: 400 });
    }
    seenPaths.add(file.path);
    pageSum += file.pageCount;
  }

  if (pageSum !== job.total_pages || pageSum > MAX_PAGES_PER_BATCH) {
    return NextResponse.json({ error: "Page totals do not match the initialized batch." }, { status: 400 });
  }

  const { data: existing, error: existingError } = await supabase.from("document_files")
    .select("id,storage_path,page_count,document_type")
    .eq("job_id", job.id)
    .eq("user_id", user.id);

  if (existingError) return NextResponse.json({ error: "Could not verify existing batch records." }, { status: 500 });

  if (existing?.length) {
    const sameFiles = existing.length === body.files.length &&
      body.files.every(file => existing.some(row => row.storage_path === file.path && row.page_count === file.pageCount && row.document_type === (file.documentType || detectDocumentType(file.name))));
    if (!sameFiles) return NextResponse.json({ error: "This batch has already been finalized with different files." }, { status: 409 });

    const fileIds = existing.map(row => row.id);
    const { count, error: pageCheckError } = await supabase.from("document_pages")
      .select("id", { count: "exact", head: true })
      .in("file_id", fileIds);
    if (pageCheckError) return NextResponse.json({ error: "Could not verify finalized page records." }, { status: 500 });
    if (count !== pageSum) {
      return NextResponse.json({ error: "Batch records are incomplete. Please contact support with the batch ID." }, { status: 409 });
    }

    return NextResponse.json({
      jobId: job.id,
      status: "uploaded",
      totalFiles: job.total_files,
      totalPages: job.total_pages,
      estimatedCredits: job.total_pages,
    });
  }

  const { data: stored, error: storageError } = await supabase.storage.from("private-documents")
    .list(`${user.id}/${job.id}`, { limit: 100 });
  if (storageError) return NextResponse.json({ error: storageError.message }, { status: 500 });

  const storedByName = new Map((stored || []).map(item => [item.name, item]));
  for (const file of body.files) {
    const filename = file.path.split("/").pop()!;
    const object = storedByName.get(filename);
    if (!object) {
      return NextResponse.json({ error: `Upload is incomplete: ${file.name} is not present in private storage.` }, { status: 409 });
    }

    // Do not trust browser-reported file size or page count. Download each
    // private object and inspect the actual PDF on the server before recording it.
    const { data: pdfBlob, error: downloadError } = await supabase.storage
      .from("private-documents")
      .download(file.path);
    if (downloadError || !pdfBlob) {
      return NextResponse.json({ error: `Could not verify uploaded file: ${file.name}.` }, { status: 409 });
    }

    if (pdfBlob.size !== file.size || pdfBlob.size <= 0 || pdfBlob.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: `Uploaded file size does not match the selected file: ${file.name}.` }, { status: 409 });
    }

    try {
      const bytes = await pdfBlob.arrayBuffer();
      const actualHash = createHash("sha256").update(Buffer.from(bytes)).digest("hex");
      if (file.hash && actualHash !== file.hash.toLowerCase()) {
        return NextResponse.json({ error: `${file.name}: file fingerprint does not match the uploaded PDF.` }, { status: 422 });
      }
      verifiedHashes.set(file.path, actualHash);
      const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false });
      const actualPageCount = pdf.getPageCount();
      if (actualPageCount < 1 || actualPageCount > MAX_PAGES_PER_FILE) {
        return NextResponse.json({ error: `${file.name}: PDF must contain 1–100 pages.` }, { status: 422 });
      }
      if (actualPageCount !== file.pageCount) {
        return NextResponse.json({
          error: `${file.name}: the server detected ${actualPageCount} pages, but the browser reported ${file.pageCount}. Please upload the PDF again.`,
        }, { status: 422 });
      }
    } catch {
      return NextResponse.json({
        error: `${file.name}: this file is not a valid readable PDF. Password-protected or damaged PDFs are not supported.`,
      }, { status: 422 });
    }
  }

  const fileRows = body.files.map(file => ({
    job_id: job.id,
    user_id: user.id,
    original_filename: file.name,
    storage_path: file.path,
    file_size: file.size,
    page_count: file.pageCount,
    document_type: file.documentType || detectDocumentType(file.name),
    file_hash: verifiedHashes.get(file.path) || null,
    status: "uploaded",
  }));

  const { data: created, error: fileError } = await supabase.from("document_files")
    .insert(fileRows)
    .select("id,page_count");

  if (fileError || !created) {
    return NextResponse.json({ error: fileError?.message || "Could not save uploaded file records." }, { status: 500 });
  }

  const pageRows = created.flatMap(file =>
    Array.from({ length: file.page_count }, (_, index) => ({
      file_id: file.id,
      page_number: index + 1,
      status: "queued",
    }))
  );

  const { error: pageError } = await supabase.from("document_pages").insert(pageRows);
  if (pageError) {
    // Compensate for a partial finalize: remove stored PDFs, then delete the
    // still-unprocessed job so its file rows cascade away. Never report success.
    const { error: cleanupStorageError } = await supabase.storage.from("private-documents").remove(
      body.files.map(file => file.path)
    );
    const { error: cleanupJobError } = await supabase.from("document_jobs")
      .delete()
      .eq("id", job.id)
      .eq("user_id", user.id);

    return NextResponse.json({
      error: "Could not finish saving page records. The upload batch was rolled back.",
      cleanupWarning: cleanupStorageError?.message || cleanupJobError?.message || undefined,
    }, { status: 500 });
  }

  return NextResponse.json({
    jobId: job.id,
    status: "uploaded",
    totalFiles: job.total_files,
    totalPages: job.total_pages,
    estimatedCredits: job.total_pages,
  });
  } finally {
    await admin.rpc("release_document_job_finalization_lock", {
      p_job_id: body.jobId!,
      p_user_id: user.id,
    });
  }
}
