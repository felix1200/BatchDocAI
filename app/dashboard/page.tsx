import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import UploadPanel from "@/components/UploadPanel";
import { getFreePagesRemaining } from "@/lib/free-page-quota";

export const metadata = { title: "Dashboard" };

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
    .in("event_type", ["free_trial_reservation", "free_trial_refund"]);
  const freePagesUsed = Math.max(0, -(freeLedger || []).reduce((sum, item) => sum + item.amount, 0));
  const freePagesRemaining = getFreePagesRemaining(freePagesUsed);

  return <main className="dashboard">
    <div className="eyebrow">Workspace</div>
    <h1>Your document batches</h1>
    <p className="muted">Signed in as {user.email}. Available credits: <strong>{account?.balance ?? 0}</strong>. Free AI pages remaining: <strong>{freePagesRemaining} / 2</strong>.{(account?.debt || 0) > 0 ? <> Outstanding credit adjustment: <strong>{account?.debt}</strong>. New purchases first repay this amount.</> : null}</p>
    <div className="actions"><Link className="button" href="/pricing">Buy credits</Link><Link className="secondary" href="/billing/history">Payment history</Link></div>
    <UploadPanel />
    <section className="panel">
      <h2>Recent jobs</h2>
      {error ? <p className="muted">Could not load jobs: {error.message}</p> : jobs?.length ? jobs.map(job=><div className="sheet-row" key={job.id}><a href={`/dashboard/${job.id}`}>{job.id.slice(0,8)} · {job.total_files} files · {job.total_pages} pages · {job.total_pages} AI pages</a><strong>{job.status}</strong></div>) : <p className="muted">No batches yet. Upload PDFs to create your first batch.</p>}
    </section>
    <p className="notice">The first 2 successfully AI-processed pages per account are free. After that, AI extraction costs 1 credit per successful page. Upload, selectable-text extraction, OCR preparation, manual review, and exports do not deduct BatchDoc credits.</p>
  </main>;
}
