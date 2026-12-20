import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { jobId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (typeof body.jobId !== "string" || !body.jobId) {
    return NextResponse.json({ error: "Missing batch ID." }, { status: 400 });
  }

  const { data: job, error: jobError } = await supabase.from("document_jobs")
    .select("id,status")
    .eq("id", body.jobId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (jobError) return NextResponse.json({ error: "Could not verify the upload batch." }, { status: 500 });
  if (!job) return NextResponse.json({ ok: true });
  if (job.status !== "uploaded") {
    return NextResponse.json({ error: "Only unprocessed uploads can be cancelled." }, { status: 409 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Secure storage is not configured." }, { status: 503 });
  }

  const { data: files, error: filesError } = await admin.from("document_files")
    .select("id,storage_path,ocr_processing_started_at")
    .eq("job_id", job.id)
    .eq("user_id", user.id);
  if (filesError) {
    return NextResponse.json({ error: "Could not verify uploaded files. The batch was not cancelled." }, { status: 500 });
  }

  // OCR may run while the job is still in the uploaded state. Do not remove
  // its source PDF or temporary signed-URL file while a recent OCR lease exists.
  const activeOcrLease = (files || []).some(file =>
    file.ocr_processing_started_at &&
    new Date(file.ocr_processing_started_at).getTime() > Date.now() - 10 * 60 * 1000
  );
  if (activeOcrLease) {
    return NextResponse.json({
      error: "OCR is still processing this batch. Wait for it to finish before cancelling the upload.",
    }, { status: 409 });
  }

  const storage = admin.storage.from("private-documents");
  const tempPaths: string[] = [];
  for (const file of files || []) {
    const tempPrefix = `ocr-tmp/${user.id}/${job.id}/${file.id}`;
    const { data: tempFiles, error: tempListError } = await storage.list(tempPrefix, { limit: 1000 });
    if (tempListError) {
      return NextResponse.json({
        error: "Could not verify temporary OCR files. The batch was not cancelled.",
      }, { status: 500 });
    }
    tempPaths.push(...(tempFiles || []).filter(item => item.id).map(item => `${tempPrefix}/${item.name}`));
  }

  if (tempPaths.length) {
    const { error: tempRemoveError } = await storage.remove([...new Set(tempPaths)]);
    if (tempRemoveError) {
      return NextResponse.json({
        error: "Could not remove temporary OCR files. The batch was not cancelled.",
      }, { status: 500 });
    }
  }

  // The upload may not have been finalized yet, so discover objects directly
  // under the batch prefix as well as using the finalized database paths.
  const { data: objects, error: listError } = await storage.list(`${user.id}/${job.id}`, { limit: 100 });
  if (listError) {
    return NextResponse.json({ error: "Could not verify uploaded PDFs. The batch was not cancelled." }, { status: 500 });
  }

  const objectPaths = (objects || [])
    .filter(item => item.id)
    .map(item => `${user.id}/${job.id}/${item.name}`);
  const databasePaths = (files || []).map(file => file.storage_path);
  const paths = [...new Set([...objectPaths, ...databasePaths])];

  if (paths.length) {
    const { error: storageError } = await storage.remove(paths);
    if (storageError) {
      return NextResponse.json({
        error: "Could not remove uploaded PDFs. The batch was not cancelled.",
      }, { status: 500 });
    }
  }

  const { data: deleted, error: deleteError } = await supabase.from("document_jobs")
    .delete()
    .eq("id", job.id)
    .eq("user_id", user.id)
    .eq("status", "uploaded")
    .select("id")
    .maybeSingle();

  if (deleteError || !deleted) {
    return NextResponse.json({
      error: "Uploaded files were removed, but the batch record could not be cancelled. Retry or contact support.",
    }, { status: 500 });
  }

  return NextResponse.json({ ok: true, cancelled: true });
}
