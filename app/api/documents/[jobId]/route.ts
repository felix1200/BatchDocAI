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
    .select("storage_path").eq("job_id", job.id).eq("user_id", user.id);
  if (filesError) return NextResponse.json({ error: "Could not verify batch files." }, { status: 500 });

  const paths = (files || []).map(file => file.storage_path);
  if (paths.length) {
    const { error: storageError } = await admin.storage.from("private-documents").remove(paths);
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
