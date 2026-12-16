"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type FileInput = { id: string; original_filename: string; page_count: number };

export default function ExtractTextPanel({ jobId, files }: { jobId: string; files: FileInput[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  async function extract() {
    if (busy || !files.length) return;
    setBusy(true);
    setError("");
    let processed = 0;
    const total = files.reduce((sum, file) => sum + file.page_count, 0);
    try {
      for (const file of files) {
        for (let startPage = 1; startPage <= file.page_count; startPage += 10) {
          setProgress(`Extracting ${file.original_filename} · pages ${startPage}–${Math.min(startPage + 9, file.page_count)} · ${processed}/${total} pages done`);
          const response = await fetch("/api/documents/extract-text", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jobId, fileId: file.id, startPage }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Text extraction failed.");
          processed += result.processedPages || 0;
          setProgress(`Extracting text · ${processed}/${total} pages done`);
        }
      }
      setProgress(`Text extraction complete · ${processed} pages processed. No AI/OCR API was called and no credits were charged.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Text extraction failed.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel">
    <h2>Free PDF text extraction</h2>
    <p className="muted">Extracts selectable text from uploaded PDFs, in groups of 10 pages. Scanned image-only pages need OCR, which is not enabled. This step does not call an AI API or use credits.</p>
    <div className="actions">
      <button className="button" type="button" disabled={busy || !files.length} onClick={extract}>
        {busy ? "Extracting…" : "Extract text from PDFs"}
      </button>
    </div>
    {progress && <p className="notice" role="status">{progress}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
