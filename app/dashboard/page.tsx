import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import UploadPanel from "@/components/UploadPanel";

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

  const { data: account } = await supabase.from("credit_accounts").select("balance").eq("user_id",user.id).maybeSingle();

  return <main className="dashboard">
    <div className="eyebrow">Workspace</div>
    <h1>Your document batches</h1>
    <p className="muted">Signed in as {user.email}. Available credits: <strong>{account?.balance ?? 0}</strong>.</p>
    <UploadPanel />
    <section className="panel">
      <h2>Recent jobs</h2>
      {error ? <p className="muted">Could not load jobs: {error.message}</p> : jobs?.length ? jobs.map(job=><div className="sheet-row" key={job.id}><a href={`/dashboard/${job.id}`}>{job.id.slice(0,8)} · {job.total_files} files · {job.total_pages} pages · {job.estimated_credits} estimated credits</a><strong>{job.status}</strong></div>) : <p className="muted">No batches yet. Upload PDFs to create your first batch.</p>}
    </section>
    <p className="notice">Upload stores PDFs in private storage. Extraction is not enabled yet; uploading does not start processing or charge credits. New accounts start at zero credits.</p>
  </main>;
}
