"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = { jobId: string; totalPages: number; enabled: boolean; jobStatus: string };

export default function AiExtractionPanel({ jobId, totalPages, enabled, jobStatus }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");

  if (!enabled) return null;
  if (!["uploaded", "queued", "processing"].includes(jobStatus)) return null;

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
          setMessage(`Finished: ${result.completedPages} pages completed, ${result.failedPages} failed, ${result.chargedCredits} credits charged, ${result.refundedCredits} refunded.`);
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
    <p className="muted">AI extraction processes one PDF file per request. Credits are reserved before processing, each file can be retried up to three times, and final charges are based only on completed pages. All AI suggestions require manual review. For scanned pages, run OCR first. Every AI suggestion requires manual review.</p>
    <p className="muted">Maximum reservation for this batch: {totalPages} credits. Your balance is checked before processing starts.</p>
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
