import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isExtractionProviderConfigured } from "@/lib/extraction/provider";
import { isOcrProviderConfigured } from "@/lib/extraction/ocr";
import AiExtractionPanel from "@/components/AiExtractionPanel";
import ReviewFields from "@/components/ReviewFields";
import ExtractTextPanel from "@/components/ExtractTextPanel";
import RuleExtractionPanel from "@/components/RuleExtractionPanel";
import BatchFilesList from "@/components/BatchFilesList";
import DeleteBatchButton from "@/components/DeleteBatchButton";
import { getFreePagesRemaining } from "@/lib/free-page-quota";

type DashboardField = {
  id: string;
  field_key: string;
  field_value: unknown;
  source_page: number | null;
  evidence: string | null;
  confidence: number | null;
  review_required: boolean;
  user_corrected: boolean;
  corrected_value: unknown;
};

type DashboardPage = {
  page_number: number;
  status: string;
  extracted_text: string | null;
  ocr_attempts: number;
  ocr_error_code: string | null;
};

type DashboardFile = {
  id: string;
  original_filename: string;
  file_size: number;
  page_count: number;
  document_type: string | null;
  status: string;
  created_at: string;
  document_extractions: DashboardField[] | null;
  document_pages: DashboardPage[] | null;
};

export default async function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: job } = await supabase.from("document_jobs")
    .select("id,status,total_files,total_pages,processed_pages,failed_pages,estimated_credits,reserved_credits,charged_credits,free_pages_reserved,free_pages_charged,created_at")
    .eq("id", jobId).eq("user_id", user.id).maybeSingle();
  if (!job) notFound();

  const { data: files } = await supabase.from("document_files")
    .select("id,original_filename,file_size,page_count,document_type,status,created_at,document_extractions(id,field_key,field_value,source_page,evidence,confidence,review_required,user_corrected,corrected_value),document_pages(page_number,status,extracted_text,ocr_attempts,ocr_error_code)")
    .eq("job_id", jobId).eq("user_id", user.id).order("created_at", { ascending: true });

  const typedFiles = (files || []) as unknown as DashboardFile[];
  const reviewFields = typedFiles.flatMap(file => (file.document_extractions || []).map(field => {
    const raw = field.user_corrected && field.corrected_value !== null
      ? field.corrected_value
      : field.field_value;
    return {
      id: field.id,
      filename: file.original_filename,
      documentType: file.document_type || "unknown",
      fieldKey: field.field_key,
      value: raw === null || raw === undefined ? "" : typeof raw === "string" ? raw : JSON.stringify(raw),
      sourcePage: field.source_page,
      evidence: field.evidence,
      confidence: field.confidence === null ? null : Number(field.confidence),
      reviewRequired: field.review_required,
      corrected: field.user_corrected,
    };
  }));

  const { data: freeLedger } = await supabase.from("credit_ledger")
    .select("amount,event_type").eq("user_id", user.id)
    .in("event_type", ["free_trial_reservation", "free_trial_refund"]);
  const freePagesUsed = Math.max(0, -(freeLedger || []).reduce((sum, item) => sum + item.amount, 0));
  const freePagesRemaining = getFreePagesRemaining(freePagesUsed);

  const estimatedPaidCredits = job.status === "uploaded"
    ? Math.max(0, job.estimated_credits - freePagesRemaining)
    : ["queued", "processing"].includes(job.status)
      ? job.reserved_credits
      : job.charged_credits;

  const storageReady = Boolean(process.env.SUPABASE_SECRET_KEY);
  const aiEnabled = storageReady && process.env.DOCUMENT_AI_ENABLED === "true" && isExtractionProviderConfigured();
  const ocrEnabled = storageReady && process.env.DOCUMENT_OCR_ENABLED === "true" && isOcrProviderConfigured();

  return <main className="dashboard">
    <Link className="secondary" href="/dashboard">← Back to batches</Link>
    <div className="eyebrow" style={{ marginTop: 28 }}>Batch details</div>
    <h1>Document batch</h1>
    <p className="muted">Job ID: {job.id}</p>
    <div className="actions" style={{ marginBottom: 16 }}><DeleteBatchButton jobId={job.id} enabled={storageReady} /></div>
    <section className="panel">
      <div className="cards">
        <div><span className="muted">Status</span><h3>{job.status}</h3></div>
        <div><span className="muted">Files / pages</span><h3>{job.total_files} / {job.total_pages}</h3></div>
        <div><span className="muted">Paid credits</span><h3>{estimatedPaidCredits}</h3></div>
      </div>
    </section>
    <section className="panel">
      <h2>Uploaded files</h2>
      <BatchFilesList jobId={jobId} files={typedFiles} />
    </section>
    <ExtractTextPanel jobId={jobId} jobStatus={job.status} ocrEnabled={ocrEnabled} aiEnabled={aiEnabled} storageReady={storageReady} files={typedFiles.map(file => ({
      id: file.id,
      original_filename: file.original_filename,
      page_count: file.page_count,
      document_pages: file.document_pages || [],
    }))} />
    <RuleExtractionPanel jobId={jobId} files={typedFiles.map(file => ({
      id: file.id,
      original_filename: file.original_filename,
      document_type: file.document_type,
      page_count: file.page_count,
      document_pages: file.document_pages || [],
    }))} />
    <AiExtractionPanel jobId={jobId} totalPages={job.total_pages} enabled={aiEnabled} jobStatus={job.status} freePagesRemaining={freePagesRemaining} freePagesReserved={job.free_pages_reserved || 0} paidLaunchEnabled={process.env.BATCHDOC_PAID_LAUNCH_ENABLED === "true"} />
    <section className="panel">
      <div className="actions" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <h2>Extracted fields</h2>
        <div className="actions">
          <a className="secondary" href={`/api/documents/${jobId}/export?format=xlsx`}>Detailed Excel</a>
          <a className="secondary" href={`/api/documents/${jobId}/export?format=csv`}>Detailed CSV</a>
          <a className="secondary" href={`/api/documents/${jobId}/export?format=json`}>Detailed JSON</a>
          <a className="secondary" href={`/api/documents/${jobId}/export?view=summary&format=xlsx`}>Summary Excel</a>
          <a className="secondary" href={`/api/documents/${jobId}/export?view=summary&format=csv`}>Summary CSV</a>
        </div>
      </div>
      <ReviewFields jobId={jobId} fields={reviewFields} ocrEnabled={ocrEnabled} />
    </section>
    <p className="notice">Uploading, selectable-text extraction, and OCR preparation do not deduct credits. Each account currently receives its first 10 successfully AI-processed pages free. No payment is required right now. We may introduce paid plans as the service grows, with notice before any charges begin. All extracted fields require human review.</p>
  </main>;
}
