import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const { jobId } = await context.params;
  let admin;
  try { admin = createAdminClient(); } catch {
    return NextResponse.json({ error: "Secure storage is not configured." }, { status: 503 });
  }

  const { data: job, error: jobError } = await admin.from("document_jobs")
    .select("id,status").eq("id", jobId).eq("user_id", user.id).maybeSingle();
  if (jobError || !job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
  if (["queued", "processing"].includes(job.status)) {
    return NextResponse.json({ error: "This batch is still processing. Delete it after processing finishes." }, { status: 409 });
  }

  const { data: files, error: filesError } = await admin.from("document_files")
    .select("id,storage_path,ocr_processing_started_at")
    .eq("job_id", job.id).eq("user_id", user.id);
  if (filesError) return NextResponse.json({ error: "Could not verify batch files." }, { status: 500 });

  // OCR runs before AI billing starts, so the job status alone cannot tell us
  // whether a provider request is still using a temporary signed PDF.
  const activeOcrLease = (files || []).some(file =>
    file.ocr_processing_started_at &&
    new Date(file.ocr_processing_started_at).getTime() > Date.now() - 10 * 60 * 1000
  );
  if (activeOcrLease) {
    return NextResponse.json({ error: "OCR is still processing this batch. Wait for it to finish before deleting the batch." }, { status: 409 });
  }

  const storage = admin.storage.from("private-documents");
  for (const file of files || []) {
    const tempPrefix = `ocr-tmp/${user.id}/${job.id}/${file.id}`;
    const { data: tempFiles, error: tempListError } = await storage.list(tempPrefix, { limit: 1000 });
    if (tempListError) {
      return NextResponse.json({ error: "Could not verify temporary OCR files. The batch was not deleted." }, { status: 500 });
    }
    // Supabase list() may include folder entries (id=null); only remove real objects.
    const tempPaths = (tempFiles || [])
      .filter(item => item.id)
      .map(item => `${tempPrefix}/${item.name}`);
    if (tempPaths.length) {
      const { error: tempRemoveError } = await storage.remove(tempPaths);
      if (tempRemoveError) {
        return NextResponse.json({ error: "Could not remove temporary OCR files. The batch was not deleted." }, { status: 500 });
      }
    }
  }

  const paths = (files || []).map(file => file.storage_path);
  if (paths.length) {
    const { error: storageError } = await storage.remove(paths);
    if (storageError) {
      return NextResponse.json({ error: "Could not remove the private PDF files. The batch was not deleted." }, { status: 500 });
    }
  }

  const { data: deleted, error: deleteError } = await admin.from("document_jobs")
    .delete().eq("id", job.id).eq("user_id", user.id).select("id").maybeSingle();
  if (deleteError || !deleted) {
    return NextResponse.json({ error: "The PDFs were removed, but the batch record could not be deleted. Retry or contact support." }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
