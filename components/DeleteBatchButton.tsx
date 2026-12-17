"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function DeleteBatchButton({ jobId, enabled = true }: { jobId: string; enabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function removeBatch() {
    if (busy || !enabled || !window.confirm("Permanently delete this batch, its PDFs, extracted text, and review results? This cannot be undone.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/documents/" + encodeURIComponent(jobId), { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not delete this batch.");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete this batch.");
    } finally {
      setBusy(false);
    }
  }

  return <div>
    <button className="secondary" type="button" disabled={busy || !enabled} onClick={removeBatch}>
      {busy ? "Deleting…" : "Delete batch and files"}
    </button>
    {!enabled && <p className="notice">Server-side storage is not configured. Batch deletion is temporarily unavailable.</p>}
    {error && <p className="notice" role="alert">{error}</p>}
  </div>;
}
