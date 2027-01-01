"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { estimateFreeAndPaidPages } from "@/lib/free-page-quota";

type Props = {
  jobId: string;
  totalPages: number;
  enabled: boolean;
  jobStatus: string;
  freePagesRemaining: number;
  freePagesReserved: number;
  paidLaunchEnabled: boolean;
  typesReady: boolean;
  textReady: boolean;
};

export default function AiExtractionPanel({ jobId, totalPages, enabled, jobStatus, freePagesRemaining, freePagesReserved, paidLaunchEnabled, typesReady, textReady }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");

  if (!enabled) return null;
  if (!["uploaded", "queued", "processing"].includes(jobStatus)) return null;

  const { freePages: freePagesForBatch, paidPages: estimatedPaidPages } = estimateFreeAndPaidPages(
    totalPages,
    jobStatus === "uploaded" ? freePagesRemaining : freePagesReserved,
  );
  const isUploaded = jobStatus === "uploaded";
  const blockedByFreeBetaLimit = isUploaded && !paidLaunchEnabled && estimatedPaidPages > 0;
  const pageLabel = (count: number) => `${count} ${count === 1 ? "page" : "pages"}`;

  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    let calls = 0;
    try {
      while (calls < 25) {
        calls++;
        setProgress(`Processing batch · step ${calls} · each request handles one file`);
        const response = await fetch("/api/documents/ai-process", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId }),
        });
        const result = await response.json();
        if (!response.ok) {
          const detail = result.detail || result.dbCode
            ? ` [${[result.detail, result.dbCode].filter(Boolean).join(" · ")}]`
            : "";
          throw new Error((result.error || "AI extraction failed.") + detail);
        }
        if (result.done) {
          setMessage(`Finished: ${result.completedPages} pages completed, ${result.failedPages} failed, ${result.freePages ?? 0} free pages used, ${result.chargedCredits} credits charged, ${result.refundedCredits} credits refunded.`);
          setProgress("");
          router.refresh();
          return;
        }
        setProgress(`Progress: ${result.completedPages} completed · ${result.failedPages} failed · ${result.pendingPages} remaining`);
      }
      setProgress("This batch is large. Select Continue to safely resume processing.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI extraction failed.");
      setProgress("You can safely retry or continue; completed files are not processed again.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  return <section className="panel workflow-panel">
    <div className="step-kicker">Step 3</div>
    <h2>Extract fields with AI</h2>
    <p className="muted">AI reads the prepared page text and suggests structured fields for this batch. Your first 10 successfully AI-processed pages per account are free; failed pages do not count toward the free allowance. All AI suggestions require manual review. For scanned pages, finish Step 2 (OCR) first.</p>
    {isUploaded && !paidLaunchEnabled ? <p className="muted">
      Your account&apos;s first 10 successfully AI-processed pages are free. This batch has {pageLabel(totalPages)} and you have {pageLabel(freePagesRemaining)} of your free allowance remaining, so {estimatedPaidPages === 0 ? `all ${pageLabel(totalPages)} in this batch are covered by the free allowance.` : `only ${pageLabel(freePagesForBatch)} in this batch can be processed free.`} The server confirms the exact allowance when processing starts.
    </p> : <p className="muted">This batch: {isUploaded ? "up to " : ""}{freePagesForBatch} free pages and {estimatedPaidPages} paid pages ({estimatedPaidPages} credits) based on your current allowance. The server confirms the exact allowance when processing starts.</p>}
    {isUploaded && !typesReady && <p className="notice" role="status">
      Choose a document type for every file in Step 1 before starting AI extraction.
    </p>}
    {isUploaded && typesReady && !textReady && <p className="notice" role="status">
      Wait for Step 2: text extraction or OCR must finish on every page before AI extraction can start. If pages still need attention, use the buttons in Step 2 above.
    </p>}
    {blockedByFreeBetaLimit && <p className="notice" role="status">
      {freePagesRemaining > 0
        ? `Paid processing is not available during the free beta. Upload a smaller batch of up to ${pageLabel(freePagesRemaining)} to use the rest of your free allowance.`
        : "Your account's first 10 free AI-processed pages have been used. Paid processing is not available during the free beta."}
    </p>}
    <div className="actions">
      <button className="button" type="button" disabled={busy || blockedByFreeBetaLimit || (isUploaded && (!typesReady || !textReady))} onClick={start}>
        {busy ? "Processing…" : jobStatus === "uploaded" ? "Start AI extraction" : "Continue AI extraction"}
      </button>
    </div>
    {progress && <p className="notice" role="status">{progress}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
