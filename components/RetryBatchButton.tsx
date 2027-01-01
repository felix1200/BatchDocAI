"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function RetryBatchButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function retry() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/documents/${jobId}/retry`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Could not retry this batch.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error while retrying this batch.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="retry-action">
    <button className="button" type="button" disabled={busy} onClick={() => void retry()}>
      {busy ? "Retrying batch…" : "Retry failed batch"}
    </button>
    <span className="muted">Reuses the uploaded PDFs and extracted text. Completed text/OCR work is kept.</span>
    {error && <p className="notice" role="alert">{error}</p>}
  </div>;
}
