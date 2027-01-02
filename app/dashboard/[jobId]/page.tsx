import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isExtractionProviderConfigured } from "@/lib/extraction/provider";
import { isOcrProviderConfigured } from "@/lib/extraction/ocr";
import BatchAutoProcessor from "@/components/BatchAutoProcessor";
import ReviewFields from "@/components/ReviewFields";
import RuleExtractionPanel from "@/components/RuleExtractionPanel";
import BatchFilesList from "@/components/BatchFilesList";
import DeleteBatchButton from "@/components/DeleteBatchButton";
import RetryBatchButton from "@/components/RetryBatchButton";
import { FREE_AI_PAGES_PER_DAY, getFreePagesRemaining, getStartOfUtcDayIso } from "@/lib/free-page-quota";
import { parseAmount } from "@/lib/validation/arithmetic";

export const metadata: Metadata = { title: "Batch workspace", robots: { index: false, follow: false } };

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
  reviewed?: boolean | null;
};

type DashboardLineItem = {
  id: string;
  line_index: number;
  description: string | null;
  quantity: string | null;
  unit_price: string | null;
  tax_rate: string | null;
  amount: string | null;
  source_page: number | null;
  evidence: string | null;
  confidence: number | null;
  user_corrected: boolean;
};

type DashboardPage = {
  page_number: number;
  status: string;
  extracted_text: string | null;
  ocr_attempts: number;
  ocr_error_code: string | null;
  ai_status?: string | null;
  ai_attempts?: number | null;
  ai_error_code?: string | null;
};

const AI_PLATFORMS: Array<[RegExp, string]> = [
  [/dashscope\.aliyuncs\.com|maas\.aliyuncs\.com/i, "Alibaba Cloud Model Studio / Bailian (阿里云百炼)"],
  [/api\.openai\.com/i, "OpenAI"],
  [/openrouter\.ai/i, "OpenRouter"],
  [/api\.deepseek\.com/i, "DeepSeek"],
  [/api\.siliconflow\.(cn|com)/i, "SiliconFlow (硅基流动)"],
  [/volces\.com|volcengine\.com/i, "Volcengine Ark / Doubao (火山方舟/豆包)"],
  [/api\.moonshot\.cn/i, "Moonshot / Kimi"],
  [/open\.bigmodel\.cn/i, "Zhipu BigModel (智谱)"],
  [/api\.minimax/i, "MiniMax"],
  [/api\.groq\.com/i, "Groq"],
  [/api\.together\.xyz/i, "Together AI"],
  [/api\.fireworks\.ai/i, "Fireworks AI"],
  [/generativelanguage\.googleapis\.com/i, "Google Gemini"],
  [/api\.anthropic\.com/i, "Anthropic"],
  [/302\.ai/i, "302.AI"],
  [/aihubmix\.com/i, "AiHubMix"],
];

function describeAiPlatform(baseUrl: string) {
  if (!baseUrl) return { platform: "Not configured", host: "" };
  try {
    const host = new URL(baseUrl).hostname;
    const match = AI_PLATFORMS.find(([pattern]) => pattern.test(host));
    return { platform: match ? match[1] : "Custom OpenAI-compatible provider", host };
  } catch {
    return { platform: "Invalid DOCUMENT_AI_BASE_URL", host: "" };
  }
}

const failureCodeMessages: Record<string, string> = {
  EXTRACTION_PROVIDER_HTTP_401: "The AI provider rejected the API key (HTTP 401). Check DOCUMENT_AI_API_KEY.",
  EXTRACTION_PROVIDER_HTTP_402: "The AI provider rejected the request for billing or quota reasons (HTTP 402 Payment Required). Top up the AI provider account or use a key/model with available balance, then retry.",
  EXTRACTION_PROVIDER_HTTP_403: "The AI provider forbade the request (HTTP 403). Check the API key permissions.",
  EXTRACTION_PROVIDER_HTTP_404: "The AI endpoint or model was not found (HTTP 404). Check DOCUMENT_AI_BASE_URL and DOCUMENT_AI_MODEL.",
  EXTRACTION_PROVIDER_HTTP_429: "The AI provider rate-limited the request or the quota is exhausted (HTTP 429).",
  EXTRACTION_PROVIDER_EMPTY_RESPONSE: "The AI provider returned an empty response.",
  EXTRACTION_PROVIDER_INVALID_JSON: "The AI provider returned text that was not valid JSON.",
  PROVIDER_EVIDENCE_NOT_IN_SOURCE: "The AI returned an evidence excerpt that could not be matched to the source page text.",
  PROVIDER_LINE_ITEM_EVIDENCE_REQUIRED: "The AI returned a line item without the required evidence excerpt.",
  PROVIDER_LINE_ITEM_EVIDENCE_NOT_IN_SOURCE: "The AI returned a line item evidence excerpt that could not be matched to the source page text.",
  PROVIDER_RETURNED_UNSUPPORTED_LINE_ITEMS: "Line items are only allowed for commercial invoices.",
  LINE_ITEMS_SAVE_FAILED: "Could not save extracted line items. Apply the latest Supabase migration (20270104000000_line_items_review_and_duplicates.sql) and retry.",
  PROVIDER_EVIDENCE_REQUIRED: "The AI returned a value without the required evidence excerpt.",
  PROVIDER_EVIDENCE_PAGE_NOT_FOUND: "The AI referenced a source page that does not exist.",
  PROVIDER_RETURNED_UNSUPPORTED_FIELD: "The AI returned a field that is not allowed for this document type.",
  PROVIDER_DOCUMENT_TYPE_MISMATCH: "The AI returned a document type that does not match the selected type.",
  DOCUMENT_TEXT_TOO_LARGE_FOR_SINGLE_AI_REQUEST: "The extracted text is too large for one AI request.",
  PROVIDER_INVALID_OUTPUT: "The AI returned JSON that does not match the expected field schema.",
};

const userFailureMessages: Record<string, string> = {
  EXTRACTION_PROVIDER_HTTP_401: "Automated processing is temporarily unavailable. Please retry later or contact support.",
  EXTRACTION_PROVIDER_HTTP_402: "Automated processing is temporarily unavailable. Please retry later or contact support.",
  EXTRACTION_PROVIDER_HTTP_403: "Automated processing is temporarily unavailable. Please retry later or contact support.",
  EXTRACTION_PROVIDER_HTTP_404: "Automated processing is temporarily unavailable. Please retry later or contact support.",
  EXTRACTION_PROVIDER_HTTP_429: "The processing service is busy right now. Wait a few minutes, then retry.",
  EXTRACTION_PROVIDER_EMPTY_RESPONSE: "The document could not be read automatically. Please retry, or upload a clearer PDF.",
  EXTRACTION_PROVIDER_INVALID_JSON: "The document could not be interpreted automatically. Please retry, or upload a clearer PDF.",
  PROVIDER_EVIDENCE_NOT_IN_SOURCE: "Some suggested values could not be matched to the source page, so they were not saved. Retry with a clear text-based PDF.",
  PROVIDER_LINE_ITEM_EVIDENCE_REQUIRED: "Some invoice line items could not be verified against the source page. Please retry.",
  PROVIDER_LINE_ITEM_EVIDENCE_NOT_IN_SOURCE: "Some invoice line items could not be matched to the source page. Please retry with a clearer PDF.",
  PROVIDER_RETURNED_UNSUPPORTED_LINE_ITEMS: "The extracted document did not match the selected document type. Check the document type and retry.",
  PROVIDER_EVIDENCE_REQUIRED: "A suggested value was missing its source evidence and was not saved. Please retry.",
  PROVIDER_EVIDENCE_PAGE_NOT_FOUND: "A suggested value referenced an unavailable page and was not saved. Please retry.",
  PROVIDER_RETURNED_UNSUPPORTED_FIELD: "The document did not match the selected document type. Check the document type and retry.",
  PROVIDER_DOCUMENT_TYPE_MISMATCH: "The document did not match the selected document type. Check the document type and retry.",
  DOCUMENT_TEXT_TOO_LARGE_FOR_SINGLE_AI_REQUEST: "This PDF contains too much text for a single processing request. Split it into smaller files and upload again.",
};

function describeFailureForUser(code: string) {
  if (userFailureMessages[code]) return userFailureMessages[code];
  if (code.startsWith("PROVIDER_INVALID_OUTPUT")) return "The extracted result could not be validated. Please retry, or upload a clearer PDF.";
  return "Automated processing did not finish for this page. Failed pages are not counted against your free AI allowance.";
}

function describeFailureCode(code: string) {
  if (failureCodeMessages[code]) return failureCodeMessages[code];
  if (code.startsWith("PROVIDER_INVALID_OUTPUT")) return failureCodeMessages.PROVIDER_INVALID_OUTPUT;
  return "";
}

const SUPPORTED_TYPES = new Set(["commercial_invoice", "business_contract", "purchase_order"]);
const ACTIVE_STATUSES = new Set(["uploaded", "queued", "processing"]);
const jobStatusLabels: Record<string, string> = {
  uploaded: "Ready to process",
  queued: "Processing",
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
  storage_path: string;
  document_extractions: DashboardField[] | null;
  document_line_items?: DashboardLineItem[] | null;
  document_pages: DashboardPage[] | null;
};

function normalizeDuplicateValue(value: unknown) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function invoiceDuplicateSignature(fields: Array<{ key: string; value: unknown }>) {
  const map = new Map(fields.map(field => [field.key, field.value]));
  const number = normalizeDuplicateValue(map.get("invoice_number"));
  const rawTotal = map.get("total");
  const parsedTotal = parseAmount(rawTotal);
  const total = parsedTotal !== null ? parsedTotal.toFixed(2) : normalizeDuplicateValue(rawTotal);
  if (!number) return null;
  return `${number}|${total}`;
}

export default async function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: job } = await supabase.from("document_jobs")
    .select("id,status,total_files,total_pages,processed_pages,failed_pages,estimated_credits,reserved_credits,charged_credits,free_pages_reserved,free_pages_charged,error_code,error_message,created_at")
    .eq("id", jobId).eq("user_id", user.id).maybeSingle();
  if (!job) notFound();

  const filesBaseSelect = "id,original_filename,file_size,page_count,document_type,status,created_at,storage_path,document_pages(page_number,status,extracted_text,ocr_attempts,ocr_error_code,ai_status,ai_attempts,ai_error_code)";
  const filesQuery = await supabase.from("document_files")
    .select(`${filesBaseSelect},document_extractions(id,field_key,field_value,source_page,evidence,confidence,review_required,user_corrected,corrected_value,reviewed),document_line_items(id,line_index,description,quantity,unit_price,tax_rate,amount,source_page,evidence,confidence,review_required,user_corrected)`)
    .eq("job_id", jobId).eq("user_id", user.id).order("created_at", { ascending: true });
  let filesData: unknown = filesQuery.data;
  if (filesQuery.error) {
    // Keep the workspace usable during rollout before the line-items migration is applied.
    const fallback = await supabase.from("document_files")
      .select(`${filesBaseSelect},document_extractions(id,field_key,field_value,source_page,evidence,confidence,review_required,user_corrected,corrected_value)`)
      .eq("job_id", jobId).eq("user_id", user.id).order("created_at", { ascending: true });
    filesData = fallback.data;
  }

  const typedFiles = (filesData || []) as DashboardFile[];
  const reviewFields = typedFiles.flatMap(file => (file.document_extractions || []).map(field => {
    const raw = field.user_corrected && field.corrected_value !== null
      ? field.corrected_value
      : field.field_value;
    return {
      id: field.id,
      fileId: file.id,
      filename: file.original_filename,
      documentType: file.document_type || "unknown",
      fieldKey: field.field_key,
      value: raw === null || raw === undefined ? "" : typeof raw === "string" ? raw : JSON.stringify(raw),
      sourcePage: field.source_page,
      evidence: field.evidence,
      confidence: field.confidence === null ? null : Number(field.confidence),
      reviewRequired: field.review_required,
      corrected: field.user_corrected,
      reviewed: Boolean(field.reviewed),
    };
  }));

  const reviewLineItems = typedFiles.flatMap(file =>
    (file.document_line_items || [])
      .slice()
      .sort((a, b) => a.line_index - b.line_index)
      .map(item => ({
        id: item.id,
        fileId: file.id,
        filename: file.original_filename,
        lineIndex: item.line_index,
        description: item.description || "",
        quantity: item.quantity || "",
        unitPrice: item.unit_price || "",
        taxRate: item.tax_rate || "",
        amount: item.amount || "",
        sourcePage: item.source_page,
        evidence: item.evidence,
        confidence: item.confidence === null ? null : Number(item.confidence),
        userCorrected: item.user_corrected,
      }))
  );

  const duplicateWarnings: Record<string, string> = {};
  const batchInvoiceSignatures = new Map<string, string>();
  const fieldFileSignature = (file: DashboardFile) => invoiceDuplicateSignature((file.document_extractions || []).map(field => ({
    key: field.field_key,
    value: field.user_corrected && field.corrected_value !== null ? field.corrected_value : field.field_value,
  })));
  for (const file of typedFiles) {
    if ((file.document_type || "") !== "commercial_invoice") continue;
    const signature = fieldFileSignature(file);
    if (!signature) continue;
    const earlier = batchInvoiceSignatures.get(signature);
    if (earlier) {
      duplicateWarnings[file.id] = `Possible duplicate invoice in this batch: matches ${earlier} (same invoice number and total).`;
    } else {
      batchInvoiceSignatures.set(signature, file.original_filename);
    }
  }
  if (batchInvoiceSignatures.size) {
    const { data: otherFiles } = await supabase.from("document_files")
      .select("id,job_id,original_filename,document_extractions(field_key,field_value,user_corrected,corrected_value)")
      .eq("user_id", user.id).neq("job_id", jobId).limit(500);
    const previous = new Map<string, string>();
    for (const file of (otherFiles || []) as Array<{ original_filename: string; document_extractions?: Array<{ field_key: string; field_value: unknown; user_corrected: boolean; corrected_value: unknown }> | null }>) {
      if (!file.document_extractions?.some(field => field.field_key === "invoice_number")) continue;
      const signature = invoiceDuplicateSignature(file.document_extractions.map(field => ({
        key: field.field_key,
        value: field.user_corrected && field.corrected_value !== null ? field.corrected_value : field.field_value,
      })));
      if (signature && !previous.has(signature)) previous.set(signature, file.original_filename);
    }
    for (const file of typedFiles) {
      if ((file.document_type || "") !== "commercial_invoice") continue;
      const signature = fieldFileSignature(file);
      if (!signature) continue;
      const match = previous.get(signature);
      if (match) {
        const message = `Possible duplicate invoice from an earlier batch: matches ${match} (same invoice number and total).`;
        duplicateWarnings[file.id] = duplicateWarnings[file.id] ? `${duplicateWarnings[file.id]} ${message}` : message;
      }
    }
  }

  const { data: freeLedger } = await supabase.from("credit_ledger")
    .select("amount,event_type").eq("user_id", user.id)
    .in("event_type", ["free_trial_reservation", "free_trial_refund"])
    .gte("created_at", getStartOfUtcDayIso());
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
  const paidLaunchEnabled = process.env.BATCHDOC_PAID_LAUNCH_ENABLED === "true";

  const pagesTotal = typedFiles.reduce((sum, file) => sum + file.page_count, 0);
  const unknownTypeCount = typedFiles.filter(file => !SUPPORTED_TYPES.has(file.document_type || "")).length;
  const typesReady = typedFiles.length > 0 && unknownTypeCount === 0;
  const hasFields = reviewFields.length > 0;
  const fieldsNeedingReview = reviewFields.filter(field => !field.reviewed).length;
  const correctedFields = reviewFields.filter(field => field.corrected).length;
  const active = ACTIVE_STATUSES.has(job.status);
  const jobStatusLabel = jobStatusLabels[job.status] || job.status;
  const showTypeSelector = active && !typesReady;
  const aiBlockedByFreeBeta = active && typesReady && aiEnabled && !paidLaunchEnabled && job.total_pages > freePagesRemaining;
  const aiFailureCodes = Array.from(new Set(
    typedFiles.flatMap(file => file.document_pages || [])
      .map(page => page.ai_error_code)
      .filter((code): code is string => Boolean(code))
  ));
  const failedPageCount = typedFiles.reduce(
    (sum, file) => sum + (file.document_pages || []).filter(page => page.ai_status === "failed").length,
    0,
  );
  const showDiagnostics = process.env.BATCHDOC_SHOW_DIAGNOSTICS === "true";
  const aiProvider = describeAiPlatform(process.env.DOCUMENT_AI_BASE_URL || "");
  const aiModel = process.env.DOCUMENT_AI_MODEL || "";

  const reviewDocuments = hasFields ? await Promise.all(typedFiles.map(async file => {
    let pdfUrl: string | null = null;
    if (file.storage_path) {
      const { data } = await supabase.storage.from("private-documents").createSignedUrl(file.storage_path, 3600);
      pdfUrl = data?.signedUrl ?? null;
    }
    return {
      id: file.id,
      filename: file.original_filename,
      documentType: file.document_type || "unknown",
      pdfUrl,
      pageCount: file.page_count,
    };
  })) : [];

  const filesForDetails = typedFiles.map(file => ({
    id: file.id,
    original_filename: file.original_filename,
    document_type: file.document_type,
    page_count: file.page_count,
    document_pages: file.document_pages || [],
  }));

  return <main className="dashboard">
    <Link className="secondary" href="/dashboard">← Back to batches</Link>
    <div className="job-head">
      <div>
        <div className="eyebrow" style={{ marginTop: 28 }}>Batch workspace</div>
        <h1>Document batch</h1>
        <p className="muted">Job ID: {job.id} · {job.total_files} file{job.total_files === 1 ? "" : "s"} · {job.total_pages} page{job.total_pages === 1 ? "" : "s"}</p>
      </div>
      <span className={`status-pill status-${job.status}`}>{jobStatusLabel}</span>
    </div>

    {showTypeSelector && <section className="panel workflow-panel">
      <div className="step-kicker">One quick step</div>
      <h2>Choose a document type for each file</h2>
      <p className="muted">We could not detect the document type for {unknownTypeCount} file{unknownTypeCount === 1 ? "" : "s"}. Select Invoice, Contract, or Purchase Order below. Processing (text extraction, OCR if needed, and AI field extraction) starts automatically as soon as every file has a type.</p>
      <BatchFilesList jobId={jobId} files={typedFiles} />
    </section>}

    {active && typesReady && <BatchAutoProcessor
      jobId={jobId}
      jobStatus={job.status}
      files={typedFiles.map(file => ({
        id: file.id,
        original_filename: file.original_filename,
        page_count: file.page_count,
        document_pages: file.document_pages || [],
      }))}
      typesReady={typesReady}
      ocrEnabled={ocrEnabled}
      aiEnabled={aiEnabled}
      paidLaunchEnabled={paidLaunchEnabled}
      freePagesRemaining={freePagesRemaining}
      totalPages={job.total_pages}
    />}

    {!active && !hasFields && <section className="panel workflow-panel">
      <div className="step-kicker">No results</div>
      <h2>We could not extract fields from this batch</h2>
      <p className="muted">No field suggestions were saved for this batch. Failed pages are not counted against your free AI allowance. You can retry without re-uploading, or delete the batch and try a clearer or smaller PDF.</p>
      {aiFailureCodes.length > 0 && <div className="failure-box" role="alert">
        <strong>What happened</strong>
        <ul>
          {Array.from(new Set(aiFailureCodes.map(describeFailureForUser))).map(message => <li key={message}>{message}</li>)}
        </ul>
      </div>}
      {aiFailureCodes.length === 0 && <p className="muted">The processing service did not return a page-level reason. Please retry; if the problem continues, contact support with batch ID {job.id.slice(0, 8)}.</p>}
      {job.status === "failed" && <RetryBatchButton jobId={jobId} />}
      {showDiagnostics && <div className="failure-box">
        <strong>Operator diagnostics</strong>
        {aiFailureCodes.length > 0 && <ul>
          {aiFailureCodes.map(code => <li key={code}><code>{code}</code>{describeFailureCode(code) ? ` — ${describeFailureCode(code)}` : ""}</li>)}
        </ul>}
        {job.error_code && <p className="muted">Batch error code: <code>{job.error_code}</code>{job.error_message ? ` — ${job.error_message}` : ""}</p>}
        <p className="muted">AI extraction provider: <strong>{aiProvider.platform}</strong>{aiProvider.host ? ` (${aiProvider.host})` : ""}{aiModel ? ` · model: ${aiModel}` : ""}</p>
      </div>}
    </section>}

    {hasFields && <section className="panel workflow-panel review-workspace-panel">
      {failedPageCount > 0 && <div className="validation-alert" role="alert">
        <strong>Results incomplete — {failedPageCount} page{failedPageCount === 1 ? "" : "s"} failed</strong>
        <p className="muted">Some pages could not be processed automatically, so the extracted data below may be incomplete. Failed pages were not counted against your free AI allowance. To process them again, upload the affected PDF as a new smaller batch.</p>
        {aiFailureCodes.length > 0 && <ul>
          {Array.from(new Set(aiFailureCodes.map(describeFailureForUser))).map(message => <li key={message}>{message}</li>)}
        </ul>}
      </div>}
      <div className="review-topline">
        <div>
          <div className="step-kicker">Step 2 · Review &amp; export</div>
          <h2>Review extracted data</h2>
          <p className="muted">Click any field to view its source page and evidence. Correct anything that is wrong, then export. Exports always use your saved values.</p>
        </div>
        <div className="export-bar">
          <a className="primary" href={`/api/documents/${jobId}/export?format=xlsx`}>Download Excel</a>
          <a className="secondary" href={`/api/documents/${jobId}/export?format=csv`}>CSV</a>
          <a className="secondary" href={`/api/documents/${jobId}/export?format=json`}>JSON</a>
        </div>
      </div>
      {fieldsNeedingReview > 0 && <p className="muted export-warning">You can export now, but {fieldsNeedingReview} field{fieldsNeedingReview === 1 ? "" : "s"} still need review. Exports always use your saved values.</p>}
      <div className="review-stats">
        <span><strong>{reviewFields.length}</strong> suggested fields</span>
        <span className={fieldsNeedingReview ? "stat-warn" : ""}><strong>{fieldsNeedingReview}</strong> need review</span>
        <span><strong>{correctedFields}</strong> corrected</span>
        <span><strong>{typedFiles.length}</strong> file{typedFiles.length === 1 ? "" : "s"} · {pagesTotal} page{pagesTotal === 1 ? "" : "s"}</span>
      </div>
      <details className="optional-panel" style={{ marginBottom: 18 }}>
        <summary><strong>Advanced export formats</strong></summary>
        <div className="optional-body">
          <p className="muted">Detailed exports list one row per extracted field with source page, evidence, and confidence. Summary exports include one row per document with review counts.</p>
          <div className="actions export-actions">
            <a className="secondary" href={`/api/documents/${jobId}/export?view=details&format=xlsx`}>Detailed Excel</a>
            <a className="secondary" href={`/api/documents/${jobId}/export?view=details&format=csv`}>Detailed CSV</a>
            <a className="secondary" href={`/api/documents/${jobId}/export?view=details&format=json`}>Detailed JSON</a>
            <a className="secondary" href={`/api/documents/${jobId}/export?view=summary&format=xlsx`}>Summary Excel</a>
            <a className="secondary" href={`/api/documents/${jobId}/export?view=summary&format=csv`}>Summary CSV</a>
          </div>
        </div>
      </details>
      <ReviewFields jobId={jobId} fields={reviewFields} lineItems={reviewLineItems} duplicateWarnings={duplicateWarnings} documents={reviewDocuments} ocrEnabled={ocrEnabled} />
    </section>}

    {!hasFields && (!active || !aiEnabled || aiBlockedByFreeBeta) && <RuleExtractionPanel jobId={jobId} files={filesForDetails} />}

    <details className="panel optional-panel">
      <summary>
        <strong>Batch files &amp; details</strong>
        <span className="muted"> — {typedFiles.length} file{typedFiles.length === 1 ? "" : "s"} · {pagesTotal} page{pagesTotal === 1 ? "" : "s"}</span>
      </summary>
      <div className="optional-body">
        <div className="cards" style={{ marginBottom: 16 }}>
          <div><span className="muted">Status</span><h3>{jobStatusLabel}</h3></div>
          {paidLaunchEnabled && <div><span className="muted">Paid credits</span><h3>{estimatedPaidCredits}</h3></div>}
          <div><span className="muted">Free AI pages remaining today</span><h3>{freePagesRemaining} / {FREE_AI_PAGES_PER_DAY}</h3></div>
        </div>
        {!showTypeSelector && <BatchFilesList jobId={jobId} files={typedFiles} />}
      </div>
    </details>

    <section className="panel danger-zone">
      <h2>Delete this batch</h2>
      <p className="muted">Permanently remove this batch, its private PDFs, extracted text, and review results. This cannot be undone.</p>
      <DeleteBatchButton jobId={job.id} enabled={storageReady} />
    </section>
    <p className="notice">Uploading, selectable-text extraction, and OCR preparation do not deduct credits. Each account currently receives up to 10 successfully AI-processed pages free per day; the allowance resets at 00:00 UTC. No payment is required right now. All extracted fields require human review.</p>
  </main>;
}
