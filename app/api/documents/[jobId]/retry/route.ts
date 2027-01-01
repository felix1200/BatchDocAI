import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(_request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { data: job, error: jobError } = await supabase
    .from("document_jobs")
    .select("id,status")
    .eq("id", jobId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (jobError || !job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });
  if (job.status !== "failed") {
    return NextResponse.json({ error: "Only failed batches can be retried." }, { status: 409 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Supabase admin configuration is missing." }, { status: 503 });
  }

  const { error: resetError } = await admin.rpc("reset_failed_document_job", {
    p_job_id: jobId,
    p_user_id: user.id,
  });
  if (resetError) {
    const code = resetError.code || "";
    const message = resetError.message || "";
    console.error("Failed to reset batch for retry", { jobId, code, message });
    if (message.includes("job_not_retryable")) {
      return NextResponse.json({ error: "This batch is no longer in a retryable state. Refresh the page and try again." }, { status: 409 });
    }
    if (message.includes("document_job_deletion_in_progress")) {
      return NextResponse.json({ error: "This batch is being deleted and cannot be retried." }, { status: 409 });
    }
    if (code === "42883" || message.includes("reset_failed_document_job")) {
      return NextResponse.json({ error: "The database retry function is missing. Apply the latest Supabase migration (20270103000000_retry_failed_jobs.sql), then try again." }, { status: 503 });
    }
    return NextResponse.json({ error: `Could not reset this batch for retry. [${message || "unknown error"} · ${code}]` }, { status: 500 });
  }

  return NextResponse.json({ ok: true, status: "uploaded" });
}
