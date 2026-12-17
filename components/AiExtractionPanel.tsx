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
};

export default function AiExtractionPanel({ jobId, totalPages, enabled, jobStatus, freePagesRemaining, freePagesReserved }: Props) {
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
        if (!response.ok) throw new Error(result.error || "AI extraction failed.");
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

  return <section className="panel">
    <h2>AI document extraction</h2>
    <p className="muted">Your first 2 successfully AI-processed pages per account are free. After that, each successful page costs 1 credit. Failed pages are not charged, and unused reservations are returned. All AI suggestions require manual review. For scanned pages, run OCR first.</p>
    <p className="muted">This batch: up to {freePagesForBatch} free pages and {estimatedPaidPages} paid pages ({estimatedPaidPages} credits) based on your current allowance. The server confirms the exact allowance when processing starts.</p>
    <div className="actions">
      <button className="button" type="button" disabled={busy} onClick={start}>
        {busy ? "Processing…" : jobStatus === "uploaded" ? "Start AI extraction" : "Continue AI extraction"}
      </button>
    </div>
    {progress && <p className="notice" role="status">{progress}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
