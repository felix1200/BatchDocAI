"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type InputPage = {
  page_number: number;
  status: string;
  extracted_text: string | null;
  ocr_attempts?: number | null;
};

export type AutoProcessFile = {
  id: string;
  original_filename: string;
  page_count: number;
  document_pages: InputPage[];
};

type Props = {
  jobId: string;
  jobStatus: string;
  files: AutoProcessFile[];
  typesReady: boolean;
  ocrEnabled: boolean;
  aiEnabled: boolean;
  paidLaunchEnabled: boolean;
  freePagesRemaining: number;
  totalPages: number;
};

const ACTIVE_STATUSES = new Set(["uploaded", "queued", "processing"]);

function friendlyProcessingError(message: string, jobId: string) {
  const fallback = `Processing paused before completion. Completed pages were kept, and failed pages are not charged. Click Retry; if it keeps happening, contact support with batch reference ${jobId.slice(0, 8)}.`;
  if (!message) return fallback;
  const technical = /migration|supabase|document_ai|api_key|extraction_provider|provider_|permission denied|schema|database|sql|credit_account|reserve_document|not configured|not enabled|temporarily unavailable on this server/i;
  if (technical.test(message) || /\[[^\]]*\]/.test(message)) return fallback;
  return message;
}

export default function BatchAutoProcessor({
  jobId,
  jobStatus,
  files,
  typesReady,
  ocrEnabled,
  aiEnabled,
  paidLaunchEnabled,
  freePagesRemaining,
  totalPages,
}: Props) {
  const router = useRouter();
  const [percent, setPercent] = useState(jobStatus === "uploaded" ? 3 : 60);
  const [stage, setStage] = useState(jobStatus === "uploaded" ? "Preparing your batch…" : "Continuing AI extraction…");
  const [message, setMessage] = useState("Processing starts automatically. Keep this page open.");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showRetry, setShowRetry] = useState(false);
  const startedRef = useRef(false);
  const runningRef = useRef(false);
  const active = ACTIVE_STATUSES.has(jobStatus);

  async function run() {
    if (runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setError("");
    setShowRetry(false);

    try {
      if (jobStatus === "uploaded") {
        setPercent(5);
        setStage("Reading PDF text");
        setMessage("Extracting selectable text from your PDFs. This step is free.");

        const totalFiles = Math.max(1, files.length);
        let fileIndex = 0;
        for (const file of files) {
          fileIndex++;
          const pages = [...(file.document_pages || [])].sort((a, b) => a.page_number - b.page_number);
          const missing = pages.filter(page => !page.extracted_text?.trim());
          for (let i = 0; i < missing.length; i += 10) {
            const chunk = missing.slice(i, i + 10);
            const pageNumbers = chunk.map(page => page.page_number);
            setStage(`Reading PDF text · ${file.original_filename}`);
            setMessage(`Pages ${pageNumbers[0]}–${pageNumbers[pageNumbers.length - 1]} of ${file.page_count}`);
            const response = await fetch("/api/documents/extract-text", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jobId, fileId: file.id, pageNumbers }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Text extraction failed.");
            const withinFile = missing.length ? (i + chunk.length) / missing.length : 1;
            setPercent(Math.min(40, 5 + Math.round(((fileIndex - 1 + withinFile) / totalFiles) * 35)));
          }
        }

        const needsOcr = files.some(file => (file.document_pages || []).some(page => !page.extracted_text?.trim()));
        if (needsOcr && ocrEnabled) {
          setPercent(42);
          setStage("Recognizing scanned pages with OCR");
          setMessage("Some pages have no selectable text. Running OCR on those pages. This step is free.");
          let ocrCalls = 0;
          const maxOcrCalls = Math.max(50, totalPages * 4 + 20);
          for (const file of files) {
            const hadMissingText = (file.document_pages || []).some(page => !page.extracted_text?.trim());
            if (!hadMissingText) continue;
            while (ocrCalls < maxOcrCalls) {
              ocrCalls++;
              setStage(`OCR · ${file.original_filename}`);
              setMessage(`Recognizing scanned page ${ocrCalls}…`);
              const response = await fetch("/api/documents/ocr", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ jobId, fileId: file.id }),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.error || "OCR failed.");
              setPercent(Math.min(58, 42 + ocrCalls * 3));
              if ((result.blockedPages || 0) > 0 && result.done) {
                throw new Error(`OCR could not read ${result.blockedPages} page(s) after several attempts. Check the PDF or re-upload it.`);
              }
              if (result.done) break;
            }
          }
        }
        setPercent(60);
      }

      if (!aiEnabled) {
        setPercent(100);
        setStage("Text is ready");
        setMessage("Text preparation is complete. Automated field extraction is temporarily unavailable, but you can still use the basic suggestions below or try again later.");
        return;
      }
      if (jobStatus === "uploaded" && !paidLaunchEnabled && totalPages > freePagesRemaining) {
        setPercent(100);
        setStage("Text is ready · not enough free AI pages today");
        setMessage(`This batch has ${totalPages} page${totalPages === 1 ? "" : "s"} and your account has ${freePagesRemaining} free AI page${freePagesRemaining === 1 ? "" : "s"} remaining today. Paid processing is not available during the free beta. Delete this batch and upload a smaller one with up to ${freePagesRemaining} page${freePagesRemaining === 1 ? "" : "s"}, or try again after the daily free allowance resets at 00:00 UTC.`);
        return;
      }

      setPercent(60);
      setStage("Extracting fields with AI");
      setMessage("AI is reading the prepared text and suggesting fields for review.");

      for (let call = 1; call <= 25; call++) {
        setMessage(`AI extraction · request ${call} · each request handles one file`);
        const response = await fetch("/api/documents/ai-process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId }),
        });
        const result = await response.json();
        if (!response.ok) {
          console.error("[batch-auto-processor] AI extraction request failed", { jobId, status: response.status, error: result.error, detail: result.detail, dbCode: result.dbCode });
          throw new Error(result.error || "AI extraction could not be completed.");
        }
        const handledPages = (result.completedPages || 0) + (result.failedPages || 0);
        setPercent(Math.min(96, 60 + Math.round((handledPages / Math.max(1, totalPages)) * 36)));
        setMessage(`${result.completedPages || 0} completed · ${result.failedPages || 0} failed · ${result.pendingPages || 0} remaining`);
        if (result.done) {
          setPercent(100);
          setStage("Done! Opening your review…");
          setMessage(`Completed ${result.completedPages || 0} page${result.completedPages === 1 ? "" : "s"}${result.failedPages ? ` · ${result.failedPages} failed` : ""}.`);
          router.refresh();
          return;
        }
      }

      setPercent(96);
      setStage("Processing paused");
      setMessage("This batch is large. Click Retry to continue processing the remaining files.");
      setShowRetry(true);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : "Processing failed.";
      console.error("[batch-auto-processor] processing paused", { jobId, error: rawMessage });
      setError(friendlyProcessingError(rawMessage, jobId));
      setStage("Processing paused");
      setMessage("You can safely retry or continue; completed pages and files are not processed again.");
      setShowRetry(true);
    } finally {
      runningRef.current = false;
      setBusy(false);
      router.refresh();
    }
  }

  useEffect(() => {
    if (!active || !typesReady || startedRef.current) return;
    startedRef.current = true;
    void run();
    // Auto-start is intentionally based on initial mount / readiness only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, typesReady]);

  if (!active) return null;

  return <section className="panel workflow-panel processing-panel" aria-live="polite">
    <div className="progress-head">
      <div>
        <div className="step-kicker">{busy ? "Processing automatically" : "Automatic processing"}</div>
        <h2>{stage}</h2>
      </div>
      <div className="progress-percent">{percent}%</div>
    </div>
    <div className="progress-track" role="progressbar" aria-label="Batch processing progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className="progress-fill" style={{ width: `${Math.max(2, Math.min(100, percent))}%` }} />
    </div>
    <p className="progress-message">{message}</p>
    {percent === 100 && !error && <p className="notice" role="status">{stage}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {showRetry && active && <div className="actions">
      <button className="button" type="button" disabled={busy} onClick={() => void run()}>
        {busy ? "Working…" : "Retry"}
      </button>
    </div>}
  </section>;
}
