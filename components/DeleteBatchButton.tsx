"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function DeleteBatchButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function removeBatch() {
    if (busy || !window.confirm("Permanently delete this batch, its PDFs, extracted text, and review results? This cannot be undone.")) return;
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
    <button className="secondary" type="button" disabled={busy} onClick={removeBatch}>
      {busy ? "Deleting…" : "Delete batch and files"}
    </button>
    {error && <p className="notice" role="alert">{error}</p>}
  </div>;
}
