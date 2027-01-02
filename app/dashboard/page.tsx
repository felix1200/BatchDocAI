import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import UploadPanel from "@/components/UploadPanel";
import DataPrivacyPanel from "@/components/DataPrivacyPanel";
import SignOutButton from "@/components/SignOutButton";
import { FREE_AI_PAGES_PER_DAY, getFreePagesRemaining, getStartOfUtcDayIso } from "@/lib/free-page-quota";

export const metadata = { title: "Dashboard", robots: { index: false, follow: false } };

const PAGE_SIZE = 20;
const jobStatusLabels: Record<string, string> = {
  uploaded: "Ready to process",
  queued: "Queued",
  processing: "Processing",
  completed: "Completed",
  partially_completed: "Partially completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const parsedPage = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const from = (page - 1) * PAGE_SIZE;

  const { data: jobs, error, count: totalJobs } = await supabase
    .from("document_jobs")
    .select("id,status,total_files,total_pages,estimated_credits,created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);

  const paidLaunchEnabled = process.env.BATCHDOC_PAID_LAUNCH_ENABLED === "true";
  const { data: account } = paidLaunchEnabled
    ? await supabase.from("credit_accounts").select("balance,debt").eq("user_id", user.id).maybeSingle()
    : { data: null };
  const { data: freeLedger } = await supabase.from("credit_ledger")
    .select("amount,event_type")
    .eq("user_id", user.id)
    .in("event_type", ["free_trial_reservation", "free_trial_refund"])
    .gte("created_at", getStartOfUtcDayIso());
  const freePagesUsed = Math.max(0, -(freeLedger || []).reduce((sum, item) => sum + item.amount, 0));
  const freePagesRemaining = getFreePagesRemaining(freePagesUsed);
  const totalPages = Math.max(1, Math.ceil((totalJobs || 0) / PAGE_SIZE));
  const pageHref = (target: number) => target <= 1 ? "/dashboard" : `/dashboard?page=${target}`;

  return <main className="dashboard">
    <div className="eyebrow">Workspace</div>
    <h1>Your document batches</h1>
    <div className="account-bar">
      <span className="muted">Signed in as {user.email}</span>
      <SignOutButton />
    </div>
    <div className="free-quota-banner" role="status">
      <strong>{freePagesRemaining} of {FREE_AI_PAGES_PER_DAY} free AI pages left today</strong>
      <span className="muted">Resets at 00:00 UTC · No credit card or payment required during the free beta</span>
    </div>
    {paidLaunchEnabled && <p className="muted">Available credits: <strong>{account?.balance ?? 0}</strong>.{(account?.debt || 0) > 0 ? <> Outstanding credit adjustment: <strong>{account?.debt}</strong>. New purchases first repay this amount.</> : null}</p>}
    <section className="panel guide-panel">
      <div className="eyebrow">How it works</div>
      <ol className="quick-steps">
        <li><span className="quick-step-number">1</span><div><strong>Upload PDFs</strong><p className="muted">Select your PDFs and confirm each document type. Keep the batch within today&apos;s free page allowance.</p></div></li>
        <li><span className="quick-step-number">2</span><div><strong>Automatic processing</strong><p className="muted">Text extraction, OCR if needed, and AI field extraction run automatically. Watch the progress bar.</p></div></li>
        <li><span className="quick-step-number">3</span><div><strong>Review &amp; export</strong><p className="muted">Check suggested values side by side with the source, save corrections, and download Excel, CSV, or JSON.</p></div></li>
      </ol>
    </section>
    <UploadPanel freePagesRemaining={freePagesRemaining} paidLaunchEnabled={paidLaunchEnabled} />
    <section className="panel">
      <div className="section-heading-row">
        <h2>Your batches</h2>
        {totalJobs ? <span className="muted">{totalJobs} total</span> : null}
      </div>
      {error ? <p className="muted">Could not load batches. Please refresh the page and try again.</p> : jobs?.length ? jobs.map(job => <div className="sheet-row job-row" key={job.id}>
        <div>
          <strong>Batch {job.id.slice(0, 8)}</strong>
          <small className="muted"> · {job.total_files} files · {job.total_pages} pages · {new Date(job.created_at).toLocaleString()}</small>
        </div>
        <div className="actions job-row-actions">
          <span className={`status-pill status-${job.status}`}>{jobStatusLabels[job.status] || job.status}</span>
          <a className="secondary" href={`/dashboard/${job.id}`}>Open batch →</a>
        </div>
      </div>) : page > 1 ? <p className="muted">No batches on this page. <Link className="text-link" href="/dashboard">Back to latest batches</Link></p> : <p className="muted">No batches yet. Upload PDFs above to create your first batch.</p>}
      {totalJobs && totalPages > 1 ? <div className="pagination-row">
        {page > 1 ? <Link className="secondary button-outline small-button" href={pageHref(page - 1)}>← Newer</Link> : <span />}
        <span className="muted">Page {Math.min(page, totalPages)} of {totalPages}</span>
        {page < totalPages ? <Link className="secondary button-outline small-button" href={pageHref(page + 1)}>Older →</Link> : <span />}
      </div> : null}
    </section>
    <DataPrivacyPanel email={user.email || "your account"} storageReady={Boolean(process.env.SUPABASE_SECRET_KEY)} />
    <p className="notice">Uploading, selectable-text extraction, OCR preparation, manual review, and exports do not consume the AI page allowance. Failed or unprocessed pages are not counted against your free AI pages. Paid plans may be introduced later, with clear notice before any charges begin.</p>
  </main>;
}
