import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { MAX_FILE_BYTES, MAX_FILES_PER_BATCH, MAX_PAGES_PER_BATCH, MAX_PAGES_PER_FILE } from "@/lib/document-types";

export const runtime = "nodejs";

type InputFile = { name: string; size: number; pageCount: number; hash?: string };

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { files?: InputFile[]; allowDuplicates?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid upload request." }, { status: 400 }); }
  const files = body.files;
  if (!Array.isArray(files) || !files.length) return NextResponse.json({ error: "Choose at least one PDF." }, { status: 400 });
  if (files.length > MAX_FILES_PER_BATCH) return NextResponse.json({ error: `A batch can contain at most ${MAX_FILES_PER_BATCH} files.` }, { status: 400 });

  let totalPages = 0;
  for (const file of files) {
    if (!file || typeof file.name !== "string" || !Number.isInteger(file.size) || !Number.isInteger(file.pageCount)) return NextResponse.json({ error: "Invalid file metadata." }, { status: 400 });
    if (file.hash !== undefined && (typeof file.hash !== "string" || !/^[a-f0-9]{64}$/i.test(file.hash))) return NextResponse.json({ error: `${file.name}: invalid file fingerprint.` }, { status: 400 });
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) return NextResponse.json({ error: `${file.name}: file must be between 1 byte and 30 MB.` }, { status: 400 });
    if (!file.name.toLowerCase().endsWith(".pdf")) return NextResponse.json({ error: `${file.name}: only PDF files are supported.` }, { status: 400 });
    if (file.pageCount < 1 || file.pageCount > MAX_PAGES_PER_FILE) return NextResponse.json({ error: `${file.name}: PDF must contain 1–100 pages.` }, { status: 400 });
    totalPages += file.pageCount;
  }
  if (totalPages > MAX_PAGES_PER_BATCH) return NextResponse.json({ error: "A batch can contain at most 500 pages." }, { status: 400 });

  const hashes = [...new Set(files.map(file => file.hash?.toLowerCase()).filter((hash): hash is string => Boolean(hash)))];
  if (hashes.length && !body.allowDuplicates) {
    const { data: existingFiles, error: duplicateError } = await supabase.from("document_files")
      .select("id,job_id,original_filename,file_hash")
      .eq("user_id", user.id)
      .in("file_hash", hashes)
      .limit(100);
    // If the file_hash column/table is not migrated yet, skip duplicate blocking.
    if (!duplicateError && existingFiles?.length) {
      const seen = new Set<string>();
      const duplicates = existingFiles
        .filter(row => !seen.has(row.file_hash) && (seen.add(row.file_hash), true))
        .map(row => ({ hash: row.file_hash, existingFilename: row.original_filename, jobId: row.job_id }));
      return NextResponse.json({
        error: "One or more PDFs were already uploaded before.",
        code: "DUPLICATE_FILES",
        duplicates,
      }, { status: 409 });
    }
  }

  const { data: job, error: jobError } = await supabase.from("document_jobs").insert({
    user_id: user.id, status: "uploaded", total_files: files.length, total_pages: totalPages, estimated_credits: totalPages
  }).select("id").single();
  if (jobError || !job) return NextResponse.json({ error: jobError?.message || "Could not create batch." }, { status: 500 });

  const uploads: { name: string; size: number; pageCount: number; hash?: string; path: string; token: string }[] = [];
  for (const file of files) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0,120);
    const path = `${user.id}/${job.id}/${crypto.randomUUID()}-${safeName}`;
    const { data, error } = await supabase.storage.from("private-documents").createSignedUploadUrl(path);
    if (error || !data?.token) {
      await supabase.from("document_jobs").delete().eq("id",job.id).eq("user_id",user.id);
      return NextResponse.json({ error: error?.message || "Could not prepare secure upload." }, { status: 500 });
    }
    uploads.push({ name:file.name, size:file.size, pageCount:file.pageCount, hash:file.hash?.toLowerCase(), path, token:data.token });
  }

  return NextResponse.json({ jobId:job.id, totalFiles:files.length, totalPages, estimatedCredits:totalPages, uploads });
}
