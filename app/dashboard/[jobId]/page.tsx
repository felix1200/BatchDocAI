import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReviewFields from "@/components/ReviewFields";
import ExtractTextPanel from "@/components/ExtractTextPanel";
import RuleExtractionPanel from "@/components/RuleExtractionPanel";
import DocumentTypeEditor from "@/components/DocumentTypeEditor";
import type { DocumentType } from "@/lib/document-types";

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
    .select("id,original_filename,file_size,page_count,document_type,status,created_at,document_extractions(id,field_key,field_value,source_page,evidence,confidence,review_required,user_corrected,corrected_value),document_pages(page_number,status,extracted_text)")
    .eq("job_id",jobId).eq("user_id",user.id).order("created_at",{ascending:true});

  const reviewFields=(files||[]).flatMap((file:any)=>(file.document_extractions||[]).map((field:any)=>{
    const raw=field.user_corrected && field.corrected_value!==null ? field.corrected_value : field.field_value;
    return {
      id:field.id,filename:file.original_filename,documentType:file.document_type||"unknown",fieldKey:field.field_key,
      value:raw===null || raw===undefined ? "" : typeof raw==="string" ? raw : JSON.stringify(raw),
      sourcePage:field.source_page,evidence:field.evidence,
      confidence:field.confidence===null ? null : Number(field.confidence),
      reviewRequired:field.review_required,corrected:field.user_corrected
    };
  }));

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
      {files?.map(file=><div className="sheet-row" key={file.id}>
        <div style={{flex:1,minWidth:0}}>
          <span>{file.original_filename}<small className="muted"> · {file.page_count} pages</small></span>
          <DocumentTypeEditor
            jobId={jobId}
            fileId={file.id}
            filename={file.original_filename}
            documentType={file.document_type as DocumentType}
            hasSuggestions={(file.document_extractions||[]).length>0}
            isUploaded={file.status === "uploaded"}
          />
          {(file.document_pages||[]).filter((page:any)=>page.extracted_text?.trim()).slice(0,3).map((page:any)=><details key={page.page_number} style={{marginTop:8}}>
            <summary>Page {page.page_number} extracted text</summary>
            <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:240,overflow:"auto"}}>{page.extracted_text.slice(0,4000)}</pre>
          </details>)}
        </div>
        <strong>{file.status}</strong>
      </div>)}
    </section>
    <ExtractTextPanel jobId={jobId} files={(files || []).map(file => ({ id: file.id, original_filename: file.original_filename, page_count: file.page_count }))} />
    <RuleExtractionPanel jobId={jobId} files={(files || []).map(file => ({ id: file.id, original_filename: file.original_filename, document_type: file.document_type }))} />
    <section className="panel">
      <div className="actions" style={{justifyContent:"space-between",flexWrap:"wrap"}}>
        <h2>Extracted fields</h2>
        <div className="actions"><a className="secondary" href={`/api/documents/${jobId}/export?format=xlsx`}>Detailed Excel</a><a className="secondary" href={`/api/documents/${jobId}/export?format=csv`}>Detailed CSV</a><a className="secondary" href={`/api/documents/${jobId}/export?format=json`}>Detailed JSON</a><a className="secondary" href={`/api/documents/${jobId}/export?view=summary&format=xlsx`}>Summary Excel</a><a className="secondary" href={`/api/documents/${jobId}/export?view=summary&format=csv`}>Summary CSV</a></div>
      </div>
      <ReviewFields jobId={jobId} fields={reviewFields}/>
    </section>
    <p className="notice">Uploading and free text extraction do not reserve or charge credits. Rule-based field suggestions are free and require manual review. AI extraction and OCR for scanned pages are not enabled.</p>
  </main>;
}
