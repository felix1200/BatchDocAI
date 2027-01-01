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

const SUPPORTED_TYPES = new Set(["commercial_invoice", "business_contract", "purchase_order"]);
const jobStatusLabels: Record<string, string> = {
  uploaded: "Ready to process",
  queued: "Queued",
  processing: "Processing",
  completed: "Completed",
  partially_completed: "Partially completed",
  failed: "Failed",
  cancelled: "Cancelled",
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

  const pagesTotal = typedFiles.reduce((sum, file) => sum + file.page_count, 0);
  const allPages = typedFiles.flatMap(file => file.document_pages || []);
  const readyPages = allPages.filter(page => page.status === "completed" && Boolean(page.extracted_text?.trim())).length;
  const unknownTypeCount = typedFiles.filter(file => !SUPPORTED_TYPES.has(file.document_type || "")).length;
  const typesReady = typedFiles.length > 0 && unknownTypeCount === 0;
  const textReady = pagesTotal > 0 && typedFiles.every(file =>
    (file.document_pages || []).length === file.page_count &&
    (file.document_pages || []).every(page => page.status === "completed" && Boolean(page.extracted_text?.trim()))
  );
  const hasFields = reviewFields.length > 0;
  const fieldsNeedingReview = reviewFields.filter(field => field.reviewRequired && !field.corrected).length;
  const correctedFields = reviewFields.filter(field => field.corrected).length;
  const steps = [
    {
      number: 1,
      title: "Check files & document types",
      detail: typesReady ? `${typedFiles.length} file${typedFiles.length === 1 ? "" : "s"} · ${pagesTotal} page${pagesTotal === 1 ? "" : "s"} · types set` : `${unknownTypeCount} file${unknownTypeCount === 1 ? "" : "s"} still need a document type`,
      done: typesReady,
    },
    {
      number: 2,
      title: "Prepare text (PDF text + OCR)",
      detail: `${readyPages} of ${pagesTotal} page${pagesTotal === 1 ? "" : "s"} ready`,
      done: textReady,
    },
    {
      number: 3,
      title: "Extract fields",
      detail: hasFields ? `${reviewFields.length} field suggestions` : "Run AI extraction (or optional free rules)",
      done: hasFields,
    },
    {
      number: 4,
      title: "Review & export",
      detail: hasFields ? `${fieldsNeedingReview} to review · ${correctedFields} corrected` : "Check values and download results",
      done: hasFields && fieldsNeedingReview === 0,
    },
  ];
  const currentStep = steps.find(step => !step.done)?.number ?? null;
  const nextAction = !typesReady
    ? `Choose a document type (Invoice, Contract, or Purchase Order) for ${unknownTypeCount > 0 ? `${unknownTypeCount} file${unknownTypeCount === 1 ? "" : "s"}` : "each file"} in Step 1 below.`
    : !textReady
      ? (job.status === "uploaded"
        ? "Text extraction and OCR start automatically on this page. You can also run, retry, or finish them in Step 2 below."
        : "Extract selectable text or run OCR for the remaining pages in Step 2 below.")
      : !hasFields
        ? "Click “Start AI extraction” in Step 3 below. If you prefer not to use AI, open the optional free rule-based suggestions in Step 3."
        : fieldsNeedingReview > 0
          ? `Review ${fieldsNeedingReview} suggested field${fieldsNeedingReview === 1 ? "" : "s"} against the page evidence, save corrections, then export from Step 4 below.`
          : "All suggested fields have been reviewed. You can still edit values and download CSV, Excel, or JSON from Step 4 below.";
  const jobStatusLabel = jobStatusLabels[job.status] || job.status;

  return <main className="dashboard">
    <Link className="secondary" href="/dashboard">← Back to batches</Link>
    <div className="job-head">
      <div>
        <div className="eyebrow" style={{ marginTop: 28 }}>Batch workspace</div>
        <h1>Document batch</h1>
        <p className="muted">Job ID: {job.id}</p>
      </div>
      <span className={`status-pill status-${job.status}`}>{jobStatusLabel}</span>
    </div>

    <section className="workflow-guide">
      <div className="eyebrow">Follow these four steps</div>
      <ol className="workflow-steps">
        {steps.map(step => <li key={step.number} className={`workflow-step-item ${step.done ? "done" : step.number === currentStep ? "active" : "upcoming"}`}>
          <div className="step-number">Step {step.number}{step.done ? " ✓" : ""}</div>
          <strong>{step.title}</strong>
          <p className="muted">{step.detail}</p>
        </li>)}
      </ol>
      <p className="next-action"><strong>Next: </strong>{nextAction}</p>
      <div className="cards job-metrics">
        <div><span className="muted">Files / pages</span><h3>{job.total_files} / {job.total_pages}</h3></div>
        <div><span className="muted">Paid credits</span><h3>{estimatedPaidCredits}</h3></div>
        <div><span className="muted">Free AI pages remaining</span><h3>{freePagesRemaining} / 10</h3></div>
      </div>
    </section>

    <section className="panel workflow-panel">
      <div className="step-kicker">Step 1</div>
      <h2>Check files & document types</h2>
      <p className="muted">Confirm the uploaded PDFs are correct and choose a document type for each file. Document types can be changed until processing or field suggestions start.</p>
      <BatchFilesList jobId={jobId} files={typedFiles} />
    </section>

    <ExtractTextPanel jobId={jobId} jobStatus={job.status} ocrEnabled={ocrEnabled} storageReady={storageReady} files={typedFiles.map(file => ({
      id: file.id,
      original_filename: file.original_filename,
      page_count: file.page_count,
      document_pages: file.document_pages || [],
    }))} />

    <AiExtractionPanel jobId={jobId} totalPages={job.total_pages} enabled={aiEnabled} jobStatus={job.status} freePagesRemaining={freePagesRemaining} freePagesReserved={job.free_pages_reserved || 0} paidLaunchEnabled={process.env.BATCHDOC_PAID_LAUNCH_ENABLED === "true"} typesReady={typesReady} textReady={textReady} />
    <RuleExtractionPanel jobId={jobId} files={typedFiles.map(file => ({
      id: file.id,
      original_filename: file.original_filename,
      document_type: file.document_type,
      page_count: file.page_count,
      document_pages: file.document_pages || [],
    }))} />

    <section className="panel workflow-panel">
      <div className="step-kicker">Step 4</div>
      <h2>Review extracted fields & export</h2>
      <p className="muted">Verify every suggested value against its source page and evidence, save your corrections, then download the results. Exports always use your corrected values.</p>
      <div className="actions export-actions">
        <a className="secondary" href={`/api/documents/${jobId}/export?format=xlsx`}>Detailed Excel</a>
        <a className="secondary" href={`/api/documents/${jobId}/export?format=csv`}>Detailed CSV</a>
        <a className="secondary" href={`/api/documents/${jobId}/export?format=json`}>Detailed JSON</a>
        <a className="secondary" href={`/api/documents/${jobId}/export?view=summary&format=xlsx`}>Summary Excel</a>
        <a className="secondary" href={`/api/documents/${jobId}/export?view=summary&format=csv`}>Summary CSV</a>
      </div>
      <ReviewFields jobId={jobId} fields={reviewFields} ocrEnabled={ocrEnabled} />
    </section>

    <section className="panel danger-zone">
      <h2>Delete this batch</h2>
      <p className="muted">Permanently remove this batch, its private PDFs, extracted text, and review results. This cannot be undone.</p>
      <DeleteBatchButton jobId={job.id} enabled={storageReady} />
    </section>
    <p className="notice">Uploading, selectable-text extraction, and OCR preparation do not deduct credits. Each account currently receives its first 10 successfully AI-processed pages free. No payment is required right now. We may introduce paid plans as the service grows, with notice before any charges begin. All extracted fields require human review.</p>
  </main>;
}
