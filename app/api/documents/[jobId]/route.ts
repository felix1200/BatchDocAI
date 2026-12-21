import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;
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

  const { data: lockResult, error: lockError } = await admin.rpc("acquire_document_job_deletion_lock", {
    p_job_id: jobId,
    p_user_id: user.id,
    p_uploaded_only: false,
  });
  if (lockError) return NextResponse.json({ error: "Could not safely lock this batch for deletion." }, { status: 500 });
  if (lockResult === "not_found") return NextResponse.json({ error: "Batch not found." }, { status: 404 });
  if (lockResult === "processing") {
    return NextResponse.json({ error: "This batch is still processing. Delete it after processing finishes." }, { status: 409 });
  }
  if (lockResult === "finalization_active") {
    return NextResponse.json({ error: "This upload is still being finalized. Wait a moment before deleting it." }, { status: 409 });
  }
  if (lockResult === "ocr_active") {
    return NextResponse.json({ error: "OCR is still processing this batch. Wait for it to finish before deleting the batch." }, { status: 409 });
  }
  if (lockResult !== "acquired") {
    return NextResponse.json({ error: "This batch is already being deleted. Refresh and try again." }, { status: 409 });
  }

  let deletedJob = false;
  try {
    const { data: files, error: filesError } = await admin.from("document_files")
      .select("id,storage_path")
      .eq("job_id", jobId).eq("user_id", user.id);
    if (filesError) return NextResponse.json({ error: "Could not verify batch files." }, { status: 500 });

    const storage = admin.storage.from("private-documents");
    for (const file of files || []) {
      const tempPrefix = `ocr-tmp/${user.id}/${jobId}/${file.id}`;
      const { data: tempFiles, error: tempListError } = await storage.list(tempPrefix, { limit: 1000 });
      if (tempListError) {
        return NextResponse.json({ error: "Could not verify temporary OCR files. The batch was not deleted." }, { status: 500 });
      }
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
      .delete().eq("id", jobId).eq("user_id", user.id).select("id").maybeSingle();
    if (deleteError || !deleted) {
      return NextResponse.json({ error: "The PDFs were removed, but the batch record could not be deleted. Retry or contact support." }, { status: 500 });
    }

    deletedJob = true;
    return NextResponse.json({ deleted: true });
  } finally {
    // A successful DELETE cascades the lock row away. On any failure, release it for retry.
    if (!deletedJob) {
      await admin.rpc("release_document_job_deletion_lock", {
        p_job_id: jobId,
        p_user_id: user.id,
      });
    }
  }
}
