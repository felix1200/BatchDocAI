import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import UploadPanel from "@/components/UploadPanel";
import DataPrivacyPanel from "@/components/DataPrivacyPanel";
import { FREE_AI_PAGES_PER_DAY, getFreePagesRemaining, getStartOfUtcDayIso } from "@/lib/free-page-quota";

export const metadata = { title: "Dashboard", robots: { index: false, follow: false } };

const jobStatusLabels: Record<string, string> = {
  uploaded: "Ready to process",
  queued: "Queued",
  processing: "Processing",
  completed: "Completed",
  partially_completed: "Partially completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: jobs, error } = await supabase
    .from("document_jobs")
    .select("id,status,total_files,total_pages,estimated_credits,created_at")
    .order("created_at", { ascending: false })
    .limit(25);

  const { data: account } = await supabase.from("credit_accounts").select("balance,debt").eq("user_id",user.id).maybeSingle();
  const { data: freeLedger } = await supabase.from("credit_ledger")
    .select("amount,event_type")
    .eq("user_id", user.id)
    .in("event_type", ["free_trial_reservation", "free_trial_refund"])
    .gte("created_at", getStartOfUtcDayIso());
  const freePagesUsed = Math.max(0, -(freeLedger || []).reduce((sum, item) => sum + item.amount, 0));
  const freePagesRemaining = getFreePagesRemaining(freePagesUsed);

  return <main className="dashboard">
    <div className="eyebrow">Workspace</div>
    <h1>Your document batches</h1>
    <p className="muted">Signed in as {user.email}. Available credits: <strong>{account?.balance ?? 0}</strong>. Free AI pages remaining today: <strong>{freePagesRemaining} / {FREE_AI_PAGES_PER_DAY}</strong> (resets daily at 00:00 UTC).{(account?.debt || 0) > 0 ? <> Outstanding credit adjustment: <strong>{account?.debt}</strong>. New purchases first repay this amount.</> : null}</p>
    <div className="actions"><Link className="button" href="/pricing">Free usage & credits</Link></div>
    <section className="panel guide-panel">
      <div className="eyebrow">How it works</div>
      <ol className="quick-steps">
        <li><span className="quick-step-number">1</span><div><strong>Upload PDFs</strong><p className="muted">Select your PDFs and confirm each document type.</p></div></li>
        <li><span className="quick-step-number">2</span><div><strong>Automatic processing</strong><p className="muted">Text extraction, OCR if needed, and AI field extraction run automatically. Watch the progress bar.</p></div></li>
        <li><span className="quick-step-number">3</span><div><strong>Review & export</strong><p className="muted">Check suggested values side by side with the source, save corrections, and download Excel, CSV, or JSON.</p></div></li>
      </ol>
    </section>
    <UploadPanel />
    <section className="panel">
      <h2>Recent batches</h2>
      {error ? <p className="muted">Could not load jobs: {error.message}</p> : jobs?.length ? jobs.map(job=><div className="sheet-row job-row" key={job.id}>
        <div>
          <strong>Batch {job.id.slice(0,8)}</strong>
          <small className="muted"> · {job.total_files} files · {job.total_pages} pages · {new Date(job.created_at).toLocaleString()}</small>
        </div>
        <div className="actions job-row-actions">
          <span className={`status-pill status-${job.status}`}>{jobStatusLabels[job.status] || job.status}</span>
          <a className="secondary" href={`/dashboard/${job.id}`}>Open batch →</a>
        </div>
      </div>) : <p className="muted">No batches yet. Upload PDFs above to create your first batch.</p>}
    </section>
    <DataPrivacyPanel email={user.email || "your account"} storageReady={Boolean(process.env.SUPABASE_SECRET_KEY)} />
    <p className="notice">Each account currently receives up to 10 successfully AI-processed pages free per day. The daily allowance resets at 00:00 UTC; unused pages do not roll over. No payment is required right now. Upload, selectable-text extraction, OCR preparation, manual review, and exports do not consume this AI page allowance. Paid plans may be introduced as the service grows, with notice before any charges begin.</p>
  </main>;
}
