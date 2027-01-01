import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getExtractionProvider } from "@/lib/extraction/provider";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_ATTEMPTS = 3;
const STALE_PROCESSING_MS = 10 * 60 * 1000;

function errorCode(error: unknown) {
  const message = error instanceof Error ? error.message : "AI_EXTRACTION_FAILED";
  return message.replace(/[^A-Z0-9_]/gi, "_").slice(0, 120) || "AI_EXTRACTION_FAILED";
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  if (process.env.DOCUMENT_AI_ENABLED !== "true") {
    return NextResponse.json({ error: "AI extraction is not enabled." }, { status: 503 });
  }

  let body: { jobId?: string };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid AI processing request." }, { status: 400 });
  }
  if (typeof body.jobId !== "string") {
    return NextResponse.json({ error: "A valid batch is required." }, { status: 400 });
  }

  let provider;
  let admin;
  try {
    provider = getExtractionProvider();
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "AI processing is not fully configured." }, { status: 503 });
  }

  const { data: job, error: jobReadError } = await admin.from("document_jobs")
    .select("id,user_id,status,total_files,total_pages,reserved_credits,free_pages_reserved")
    .eq("id", body.jobId).eq("user_id", user.id).maybeSingle();
  if (jobReadError || !job) return NextResponse.json({ error: "Batch not found." }, { status: 404 });

  const { data: jobFiles, error: jobFilesError } = await admin.from("document_files")
    .select("id,document_type").eq("job_id", job.id).eq("user_id", user.id);
  if (jobFilesError || !jobFiles || jobFiles.length !== job.total_files) {
    return NextResponse.json({ error: "Could not verify all files in this batch." }, { status: 409 });
  }
  if (jobFiles.some(file => file.document_type === "unknown")) {
    return NextResponse.json({ error: "Set a supported document type for every file before starting AI extraction." }, { status: 422 });
  }

  let freePagesReserved = job.free_pages_reserved || 0;
  if (job.status === "uploaded") {
    // Self-heal accounts created before the profile/credit trigger existed.
    const { data: creditAccount, error: creditAccountError } = await admin.from("credit_accounts")
      .select("user_id").eq("user_id", user.id).maybeSingle();
    if (creditAccountError) {
      console.error("[documents/ai-process] credit account lookup failed", { jobId: job.id, userId: user.id, error: creditAccountError });
      return NextResponse.json({ error: "Could not verify your credit account. Please refresh the page and try again." }, { status: 500 });
    }
    if (!creditAccount) {
      const { error: createAccountError } = await admin.from("credit_accounts").insert({ user_id: user.id, balance: 0 });
      if (createAccountError) {
        console.error("[documents/ai-process] credit account provisioning failed", { jobId: job.id, userId: user.id, error: createAccountError });
        return NextResponse.json({ error: "Your account has no credit record yet and it could not be created automatically. Please contact support." }, { status: 500 });
      }
    }

    const { error: reserveError } = await admin.rpc("reserve_document_job_credits", {
      p_job_id: job.id,
      p_user_id: user.id,
    });
    if (reserveError) {
      const message = reserveError.message || "";
      console.error("[documents/ai-process] reserve_document_job_credits failed", {
        jobId: job.id,
        userId: user.id,
        code: reserveError.code,
        message,
        details: reserveError.details,
        hint: reserveError.hint,
      });
      const lowered = message.toLowerCase();
      const permissionDenied = lowered.includes("permission denied");
      const missingFunction = lowered.includes("could not find the function") || lowered.includes("does not exist");
      const status = message.includes("insufficient_credits") ? 402
        : message.includes("job_not_found") ? 404
        : message.includes("server_only") || permissionDenied || missingFunction ? 503
        : message.includes("text_extraction_incomplete") || message.includes("upload_batch_incomplete") || message.includes("deletion_in_progress") || message.includes("finalization_in_progress") || message.includes("text_processing_in_progress") || message.includes("job_not_reservable") || message.includes("credit_account_not_found") ? 409
        : 400;
      const error = status === 402
        ? (process.env.BATCHDOC_PAID_LAUNCH_ENABLED !== "true" ? "This batch needs more AI pages than your remaining free allowance today. Additional paid processing is not available during the free beta; upload a smaller batch within your remaining free pages or try again after the daily allowance resets at 00:00 UTC." : "This batch exceeds your remaining free-page allowance. Add credits to process the paid pages.")
        : message.includes("deletion_in_progress") ? "This batch is being deleted. Refresh the page and try again later."
        : message.includes("finalization_in_progress") ? "This batch is still being finalized. Refresh the page and try again shortly."
        : message.includes("text_processing_in_progress") ? "PDF text extraction or OCR is still running. Wait for it to finish before starting AI extraction."
        : message.includes("job_not_found") ? "Batch not found. Refresh the page and try again."
        : message.includes("server_only") ? "AI processing is not configured with the correct server credentials. Please check the server environment."
        : permissionDenied ? "The database denied access to the AI reservation function. Apply the latest Supabase migration (20270102000000_daily_free_ai_pages.sql) in the Supabase SQL Editor, then retry."
        : missingFunction ? "The AI reservation database function is missing or out of date. Apply the Supabase migrations in the SQL Editor, then retry."
        : message.includes("job_not_reservable") ? "This batch is no longer waiting to start AI extraction. Refresh the page to see its latest status."
        : message.includes("credit_account_not_found") ? "Your account credit record is missing. Refresh the page and try again; contact support if it persists."
        : status === 409 ? "Extract selectable text or run OCR on every page before starting AI extraction."
        : /^[a-z0-9_]{2,80}$/i.test(message) ? `This batch cannot be started for AI extraction (${message}).`
        : "This batch cannot be started for AI extraction. Please refresh the page and try again.";
      return NextResponse.json({ error, detail: message || null, dbCode: reserveError.code || null }, { status });
    }
    const { data: reservedJob } = await admin.from("document_jobs")
      .select("free_pages_reserved").eq("id", job.id).maybeSingle();
    freePagesReserved = reservedJob?.free_pages_reserved || 0;
  } else if (!["queued", "processing"].includes(job.status)) {
    return NextResponse.json({ status: job.status, done: true });
  }

  // Recover a file whose serverless invocation died while it was processing.
  const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();
  const { data: staleFiles } = await admin.from("document_files")
    .select("id")
    .eq("job_id", job.id).eq("user_id", user.id).eq("status", "processing")
    .lt("ai_processing_started_at", staleBefore);
  for (const staleFile of staleFiles || []) {
    const { data: stalePages } = await admin.from("document_pages")
      .select("id,ai_status,ai_attempts")
      .eq("file_id", staleFile.id);
    const retryable = (stalePages || []).some(page =>
      ["queued", "processing"].includes(page.ai_status) && (page.ai_attempts || 0) < MAX_ATTEMPTS
    );
    if (retryable) {
      await admin.from("document_pages").update({
        ai_status: "queued",
        ai_error_code: "PROCESSING_LEASE_EXPIRED",
        ai_processing_started_at: null,
      }).eq("file_id", staleFile.id).in("ai_status", ["queued", "processing"]).lt("ai_attempts", MAX_ATTEMPTS);
      await admin.from("document_pages").update({
        ai_status: "failed",
        ai_error_code: "MAX_ATTEMPTS_EXCEEDED",
        ai_processed_at: new Date().toISOString(),
        ai_processing_started_at: null,
      }).eq("file_id", staleFile.id).in("ai_status", ["queued", "processing"]).gte("ai_attempts", MAX_ATTEMPTS);
      await admin.from("document_files").update({ status: "queued", ai_processing_started_at: null })
        .eq("id", staleFile.id).eq("status", "processing");
    } else {
      await admin.from("document_pages").update({
        ai_status: "failed",
        ai_error_code: "MAX_ATTEMPTS_EXCEEDED",
        ai_processed_at: new Date().toISOString(),
        ai_processing_started_at: null,
      }).eq("file_id", staleFile.id).in("ai_status", ["queued", "processing"]);
      await admin.from("document_files").update({
        status: "failed", ai_processing_started_at: null, completed_at: new Date().toISOString(),
      }).eq("id", staleFile.id).eq("status", "processing");
    }
  }

  await admin.from("document_jobs").update({ status: "processing" })
    .eq("id", job.id).in("status", ["queued", "processing"]);

  const { data: nextFile } = await admin.from("document_files")
    .select("id,original_filename,document_type,page_count,status")
    .eq("job_id", job.id).eq("user_id", user.id).eq("status", "queued")
    .order("created_at", { ascending: true }).limit(1).maybeSingle();

  if (nextFile) {
    // Claim the file atomically. Only one invocation can change queued -> processing.
    const { data: claimed } = await admin.from("document_files")
      .update({ status: "processing", ai_processing_started_at: new Date().toISOString() })
      .eq("id", nextFile.id).eq("status", "queued").select("id").maybeSingle();

    if (claimed) {
      const { data: pages, error: pagesError } = await admin.from("document_pages")
        .select("id,page_number,status,extracted_text,ai_status,ai_attempts")
        .eq("file_id", nextFile.id).order("page_number", { ascending: true });

      try {
        if (pagesError || !pages || pages.length !== nextFile.page_count ||
          pages.some(page => page.status !== "completed" || !page.extracted_text?.trim())) {
          throw new Error("SELECTABLE_TEXT_REQUIRED");
        }
        if (nextFile.document_type === "unknown") throw new Error("UNSUPPORTED_DOCUMENT_TYPE");

        if (pages.some(page => page.ai_status !== "queued")) throw new Error("PAGE_STATE_NOT_QUEUED");
        for (const page of pages) {
          const { data: claimedPage, error: pageClaimError } = await admin.from("document_pages")
            .update({
              ai_status: "processing",
              ai_attempts: (page.ai_attempts || 0) + 1,
              ai_processing_started_at: new Date().toISOString(),
              ai_error_code: null,
            })
            .eq("id", page.id).eq("ai_status", "queued").select("id").maybeSingle();
          if (pageClaimError || !claimedPage) throw new Error("PAGE_CLAIM_FAILED");
        }

        const result = await provider.extract({
          fileName: nextFile.original_filename,
          documentType: nextFile.document_type as Exclude<typeof nextFile.document_type, "unknown">,
          pages: pages.map(page => ({ pageNumber: page.page_number, text: page.extracted_text || "" })),
        });

        const { data: existing, error: existingError } = await admin.from("document_extractions")
          .select("id,field_key,user_corrected")
          .eq("file_id", nextFile.id);
        if (existingError) throw new Error("EXTRACTION_READ_FAILED");

        const existingByKey = new Map((existing || []).map(item => [item.field_key, item]));
        for (const field of result.fields) {
          const current = existingByKey.get(field.key);
          if (current?.user_corrected) continue;
          const values = {
            field_value: field.value,
            source_page: field.sourcePage,
            evidence: field.evidence,
            confidence: field.confidence,
            review_required: true,
            updated_at: new Date().toISOString(),
          };
          const write = current
            ? await admin.from("document_extractions").update(values).eq("id", current.id).eq("user_corrected", false)
            : await admin.from("document_extractions").insert({ file_id: nextFile.id, field_key: field.key, ...values });
          if (write.error) throw new Error("EXTRACTION_SAVE_FAILED");
        }

        const { error: deleteLineItemsError } = await admin.from("document_line_items").delete().eq("file_id", nextFile.id);
        if (deleteLineItemsError) throw new Error("LINE_ITEMS_SAVE_FAILED");
        if (result.lineItems.length) {
          const lineRows = result.lineItems.map((item, index) => ({
            file_id: nextFile.id,
            line_index: index + 1,
            description: item.description,
            quantity: item.quantity === null ? null : String(item.quantity),
            unit_price: item.unitPrice === null ? null : String(item.unitPrice),
            tax_rate: item.taxRate === null ? null : String(item.taxRate),
            amount: item.amount === null ? null : String(item.amount),
            source_page: item.sourcePage,
            evidence: item.evidence,
            confidence: item.confidence,
            review_required: true,
            user_corrected: false,
          }));
          const { error: lineItemsError } = await admin.from("document_line_items").insert(lineRows);
          if (lineItemsError) throw new Error("LINE_ITEMS_SAVE_FAILED");
        }

        const completedAt = new Date().toISOString();
        const { error: completePagesError } = await admin.from("document_pages").update({
          ai_status: "completed",
          ai_error_code: null,
          ai_processed_at: completedAt,
        }).eq("file_id", nextFile.id).eq("ai_status", "processing");
        if (completePagesError) throw new Error("PAGE_COMPLETION_FAILED");

        await admin.from("document_files").update({ status: "completed", completed_at: completedAt, ai_processing_started_at: null })
          .eq("id", nextFile.id).eq("status", "processing");
      } catch (error) {
        const code = errorCode(error);
        const { data: attemptRows } = await admin.from("document_pages")
          .select("ai_attempts").eq("file_id", nextFile.id);
        const attempts = Math.max(0, ...(attemptRows || []).map(row => row.ai_attempts || 0));
        const nonRetryable = [
          "SELECTABLE_TEXT_REQUIRED",
          "UNSUPPORTED_DOCUMENT_TYPE",
          "PAGE_STATE_NOT_QUEUED",
          "PAGE_CLAIM_FAILED",
        ].includes(code) || /EXTRACTION_PROVIDER_HTTP_(400|401|402|403|404|422)/.test(code);
        const retry = !nonRetryable && attempts < MAX_ATTEMPTS;
        await admin.from("document_pages").update({
          ai_status: retry ? "queued" : "failed",
          ai_error_code: code,
          ai_processing_started_at: null,
          ai_processed_at: retry ? null : new Date().toISOString(),
        }).eq("file_id", nextFile.id).in("ai_status", ["queued", "processing"]);
        await admin.from("document_files").update({
          status: retry ? "queued" : "failed",
          ai_processing_started_at: null,
          completed_at: retry ? null : new Date().toISOString(),
        }).eq("id", nextFile.id).eq("status", "processing");
        await admin.from("document_processing_events").insert({
          job_id: job.id,
          file_id: nextFile.id,
          event_type: retry ? "ai_file_retry_scheduled" : "ai_file_failed",
          event_data: { code, attempt: attempts, maxAttempts: MAX_ATTEMPTS },
        });
      }
    }
  }

  const { data: allPages, error: allPagesError } = await admin.from("document_pages")
    .select("ai_status,ai_error_code")
    .in("file_id", (await admin.from("document_files").select("id").eq("job_id", job.id).eq("user_id", user.id)).data?.map(file => file.id) || []);
  if (allPagesError || !allPages) {
    return NextResponse.json({ error: "Could not verify processing status. Retry this batch." }, { status: 500 });
  }

  const pending = allPages.filter(page => ["queued", "processing", "pending"].includes(page.ai_status)).length;
  const completed = allPages.filter(page => page.ai_status === "completed").length;
  const failed = allPages.filter(page => page.ai_status === "failed").length;
  const failureCodes = Array.from(new Set(
    allPages.map(page => page.ai_error_code).filter((code): code is string => Boolean(code))
  ));

  if (pending > 0) {
    return NextResponse.json({
      status: "processing",
      done: false,
      completedPages: completed,
      failedPages: failed,
      pendingPages: pending,
      message: "One file was processed. Continue to process the next file.",
    });
  }

  const finalStatus = completed === job.total_pages ? "completed"
    : completed > 0 ? "partially_completed" : "failed";
  const failureCode = failureCodes[0] || "some_pages_failed";
  const failureMessage = failed
    ? `Failed pages: ${failureCodes.length ? failureCodes.join(", ") : "unknown error"}.`
    : null;
  const { error: settleError } = await admin.rpc("settle_document_job", {
    p_job_id: job.id,
    p_status: finalStatus,
    p_charged_credits: completed,
    p_error_code: failed ? failureCode : null,
    p_error_message: failureMessage,
  });
  if (settleError) {
    return NextResponse.json({ error: "Processing finished but credit settlement needs retry. Please contact support with the batch ID." }, { status: 500 });
  }

  const { data: settledJob } = await admin.from("document_jobs")
    .select("reserved_credits,free_pages_reserved,free_pages_charged,charged_credits,refunded_credits")
    .eq("id", job.id).maybeSingle();
  const reservedCredits = settledJob?.reserved_credits ?? job.reserved_credits;
  const freePages = settledJob?.free_pages_charged ?? Math.min(freePagesReserved, completed);
  const chargedCredits = settledJob?.charged_credits ?? Math.max(0, completed - freePages);
  return NextResponse.json({
    status: finalStatus,
    done: true,
    completedPages: completed,
    failedPages: failed,
    failureCodes,
    freePages,
    chargedCredits,
    refundedCredits: settledJob?.refunded_credits ?? Math.max(0, reservedCredits - chargedCredits),
  });
}
