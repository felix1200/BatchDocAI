import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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

  return <main className="dashboard">
    <div className="eyebrow">Workspace</div>
    <h1>Your document batches</h1>
    <p className="muted">Signed in as {user.email}. Upload and extraction processing will be enabled after the worker and billing flow are connected.</p>
    <section className="panel">
      <h2>Recent jobs</h2>
      {error ? <p className="muted">Could not load jobs: {error.message}</p> : jobs?.length ? jobs.map(job=><div className="sheet-row" key={job.id}><span>{job.id.slice(0,8)} · {job.total_files} files · {job.total_pages} pages</span><strong>{job.status}</strong></div>) : <p className="muted">No batches yet. Your document jobs will appear here.</p>}
    </section>
    <p className="notice">Credit balance starts at 0. No free processing credits or test-account bypasses are enabled.</p>
  </main>;
}
