import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { jobId?: string };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (typeof body.jobId !== "string" || !body.jobId) {
    return NextResponse.json({ error: "Missing batch ID." }, { status: 400 });
  }

  let admin;
  try { admin = createAdminClient(); } catch {
    return NextResponse.json({ error: "Secure storage is not configured." }, { status: 503 });
  }

  // Locking the job row prevents a new OCR request from acquiring a lease
  // between the active-lease check and removal of the source PDF.
  const { data: lockResult, error: lockError } = await admin.rpc("acquire_document_job_deletion_lock", {
    p_job_id: body.jobId,
    p_user_id: user.id,
    p_uploaded_only: true,
  });
  if (lockError) return NextResponse.json({ error: "Could not safely lock this upload for cancellation." }, { status: 500 });
  if (lockResult === "not_found") return NextResponse.json({ ok: true });
  if (lockResult === "invalid_status") {
    return NextResponse.json({ error: "Only unprocessed uploads can be cancelled." }, { status: 409 });
  }
  if (lockResult === "finalization_active") {
    return NextResponse.json({ error: "This upload is still being finalized. Wait a moment before cancelling it." }, { status: 409 });
  }
  if (lockResult === "ocr_active") {
    return NextResponse.json({ error: "OCR is still processing this batch. Wait for it to finish before cancelling the upload." }, { status: 409 });
  }
  if (lockResult !== "acquired") {
    return NextResponse.json({ error: "This upload is already being cancelled or deleted. Refresh and try again." }, { status: 409 });
  }

  let cancelled = false;
  try {
    const { data: files, error: filesError } = await admin.from("document_files")
      .select("id,storage_path")
      .eq("job_id", body.jobId)
      .eq("user_id", user.id);
    if (filesError) {
      return NextResponse.json({ error: "Could not verify uploaded files. The batch was not cancelled." }, { status: 500 });
    }

    const storage = admin.storage.from("private-documents");
    const tempPaths: string[] = [];
    for (const file of files || []) {
      const tempPrefix = `ocr-tmp/${user.id}/${body.jobId}/${file.id}`;
      const { data: tempFiles, error: tempListError } = await storage.list(tempPrefix, { limit: 1000 });
      if (tempListError) {
        return NextResponse.json({ error: "Could not verify temporary OCR files. The batch was not cancelled." }, { status: 500 });
      }
      tempPaths.push(...(tempFiles || []).filter(item => item.id).map(item => `${tempPrefix}/${item.name}`));
    }

    if (tempPaths.length) {
      const { error: tempRemoveError } = await storage.remove([...new Set(tempPaths)]);
      if (tempRemoveError) {
        return NextResponse.json({ error: "Could not remove temporary OCR files. The batch was not cancelled." }, { status: 500 });
      }
    }

    // Discover direct uploads too: an upload can be cancelled before finalization
    // has created document_files rows.
    const { data: objects, error: listError } = await storage.list(`${user.id}/${body.jobId}`, { limit: 100 });
    if (listError) {
      return NextResponse.json({ error: "Could not verify uploaded PDFs. The batch was not cancelled." }, { status: 500 });
    }

    const objectPaths = (objects || []).filter(item => item.id).map(item => `${user.id}/${body.jobId}/${item.name}`);
    const databasePaths = (files || []).map(file => file.storage_path);
    const paths = [...new Set([...objectPaths, ...databasePaths])];
    if (paths.length) {
      const { error: storageError } = await storage.remove(paths);
      if (storageError) {
        return NextResponse.json({ error: "Could not remove uploaded PDFs. The batch was not cancelled." }, { status: 500 });
      }
    }

    const { data: deleted, error: deleteError } = await admin.from("document_jobs")
      .delete()
      .eq("id", body.jobId)
      .eq("user_id", user.id)
      .eq("status", "uploaded")
      .select("id")
      .maybeSingle();
    if (deleteError || !deleted) {
      return NextResponse.json({ error: "Uploaded files were removed, but the batch record could not be cancelled. Retry or contact support." }, { status: 500 });
    }

    cancelled = true;
    return NextResponse.json({ ok: true, cancelled: true });
  } finally {
    if (!cancelled) {
      await admin.rpc("release_document_job_deletion_lock", {
        p_job_id: body.jobId,
        p_user_id: user.id,
      });
    }
  }
}
