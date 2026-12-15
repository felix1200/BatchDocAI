import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function JobPage({ params }: { params: Promise<{jobId:string}> }) {
  const { jobId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: job } = await supabase.from("document_jobs")
    .select("id,status,total_files,total_pages,processed_pages,failed_pages,estimated_credits,reserved_credits,charged_credits,created_at")
    .eq("id",jobId).eq("user_id",user.id).maybeSingle();
  if (!job) notFound();

  const { data: files } = await supabase.from("document_files")
    .select("id,original_filename,file_size,page_count,document_type,status,created_at")
    .eq("job_id",jobId).eq("user_id",user.id).order("created_at",{ascending:true});

  return <main className="dashboard">
    <a className="secondary" href="/dashboard">← Back to batches</a>
    <div className="eyebrow" style={{marginTop:28}}>Batch details</div>
    <h1>Document batch</h1>
    <p className="muted">Job ID: {job.id}</p>
    <section className="panel">
      <div className="cards">
        <div><span className="muted">Status</span><h3>{job.status}</h3></div>
        <div><span className="muted">Files / pages</span><h3>{job.total_files} / {job.total_pages}</h3></div>
        <div><span className="muted">Estimated credits</span><h3>{job.estimated_credits}</h3></div>
      </div>
    </section>
    <section className="panel">
      <h2>Uploaded files</h2>
      {files?.map(file=><div className="sheet-row" key={file.id}><span>{file.original_filename}<small className="muted"> · {file.page_count} pages · {file.document_type}</small></span><strong>{file.status}</strong></div>)}
    </section>
    <section className="panel">
      <h2>Extraction status</h2>
      <p className="muted">This batch is safely uploaded and stored privately. The extraction provider and background worker are not connected yet, so no fields have been generated and no credits have been charged.</p>
    </section>
  </main>;
}
