"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type FileInput = { id: string; original_filename: string; document_type: string };

export default function RuleExtractionPanel({ jobId, files }: { jobId: string; files: FileInput[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function extract(file: FileInput) {
    if (busy) return;
    setBusy(file.id); setMessage(""); setError("");
    try {
      const response = await fetch("/api/documents/extract-fields", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId, fileId: file.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Field extraction failed.");
      setMessage(`${file.original_filename}: ${result.fieldsFound} suggested fields found; ${result.fieldsSaved} saved. All suggestions require review.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Field extraction failed.");
    } finally { setBusy(null); }
  }

  return <section className="panel">
    <h2>Free rule-based field suggestions</h2>
    <p className="muted">Finds clearly labeled invoice or contract values in selectable PDF text. It does not use AI or OCR. Every suggestion is marked for manual review; ambiguous values are left blank.</p>
    {files.map(file => <div className="sheet-row" key={file.id}>
      <div><strong>{file.original_filename}</strong><small className="muted"> · {file.document_type.replaceAll("_", " ")}</small></div>
      <button className="button" type="button" disabled={!!busy} onClick={() => extract(file)}>
        {busy === file.id ? "Extracting…" : "Suggest fields"}
      </button>
    </div>)}
    {message && <p className="notice" role="status">{message}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
