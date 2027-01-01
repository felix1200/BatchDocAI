import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { DOCUMENT_RETENTION_DAYS, getRetentionCutoffIso } from "@/lib/retention";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const DELETE_BATCH_SIZE = 25;

function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (token.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(token), Buffer.from(secret));
}

async function deleteExpiredJob(
  admin: ReturnType<typeof createAdminClient>,
  job: { id: string; user_id: string },
): Promise<"deleted" | "skipped" | "failed"> {
  const { data: lockResult, error: lockError } = await admin.rpc("acquire_document_job_deletion_lock", {
    p_job_id: job.id,
    p_user_id: job.user_id,
    p_uploaded_only: false,
  });
  if (lockError) {
    console.error("Retention cleanup lock error", { jobId: job.id, message: lockError.message });
    return "failed";
  }
  if (lockResult !== "acquired") return "skipped";

  let deletedJob = false;
  try {
    const { data: files, error: filesError } = await admin
      .from("document_files")
      .select("id,storage_path")
      .eq("job_id", job.id)
      .eq("user_id", job.user_id);
    if (filesError) {
      console.error("Retention cleanup file lookup error", { jobId: job.id, message: filesError.message });
      return "failed";
    }

    const storage = admin.storage.from("private-documents");
    for (const file of files || []) {
      const tempPrefix = `ocr-tmp/${job.user_id}/${job.id}/${file.id}`;
      const { data: tempFiles, error: tempListError } = await storage.list(tempPrefix, { limit: 1000 });
      if (tempListError) {
        console.error("Retention cleanup temp list error", { jobId: job.id, message: tempListError.message });
        return "failed";
      }
      const tempPaths = (tempFiles || [])
        .filter(item => item.id)
        .map(item => `${tempPrefix}/${item.name}`);
      if (tempPaths.length) {
        const { error: tempRemoveError } = await storage.remove(tempPaths);
        if (tempRemoveError) {
          console.error("Retention cleanup temp remove error", { jobId: job.id, message: tempRemoveError.message });
          return "failed";
        }
      }
    }

    const paths = (files || []).map(file => file.storage_path);
    if (paths.length) {
      const { error: storageError } = await storage.remove(paths);
      if (storageError) {
        console.error("Retention cleanup storage remove error", { jobId: job.id, message: storageError.message });
        return "failed";
      }
    }

    const { data: removed, error: deleteError } = await admin
      .from("document_jobs")
      .delete()
      .eq("id", job.id)
      .eq("user_id", job.user_id)
      .select("id")
      .maybeSingle();
    if (deleteError || !removed) {
      console.error("Retention cleanup delete error", { jobId: job.id, message: deleteError?.message || "not deleted" });
      return "failed";
    }
    deletedJob = true;
    return "deleted";
  } finally {
    if (!deletedJob) {
      await admin.rpc("release_document_job_deletion_lock", {
        p_job_id: job.id,
        p_user_id: job.user_id,
      });
    }
  }
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  }
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Supabase admin configuration is missing." }, { status: 503 });
  }

  const cutoff = getRetentionCutoffIso();
  const { data: expiredJobs, error: jobsError } = await admin
    .from("document_jobs")
    .select("id,user_id")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(DELETE_BATCH_SIZE);
  if (jobsError) {
    return NextResponse.json({ error: "Could not read expired batches." }, { status: 500 });
  }

  const counts = { deleted: 0, skipped: 0, failed: 0 };
  for (const job of expiredJobs || []) {
    const outcome = await deleteExpiredJob(admin, job);
    counts[outcome]++;
  }

  return NextResponse.json({
    ok: counts.failed === 0,
    retentionDays: DOCUMENT_RETENTION_DAYS,
    cutoff,
    scanned: expiredJobs?.length ?? 0,
    ...counts,
  });
}
