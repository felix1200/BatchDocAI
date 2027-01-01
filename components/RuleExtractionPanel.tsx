"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getRuleExtractionReadiness } from "@/lib/document-extraction/readiness";

type PageInput = { page_number: number; status: string; extracted_text: string | null };
type FileInput = {
  id: string;
  original_filename: string;
  document_type: string | null;
  page_count: number;
  document_pages: PageInput[];
};


export default function RuleExtractionPanel({ jobId, files }: { jobId: string; files: FileInput[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | "batch" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [failures, setFailures] = useState<string[]>([]);

  const readyFiles = useMemo(() => files.filter(file => getRuleExtractionReadiness(file).ready), [files]);
  const skippedFiles = files.length - readyFiles.length;

  async function requestSuggestions(file: FileInput) {
    const response = await fetch("/api/documents/extract-fields", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId, fileId: file.id }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Field extraction failed.");
    return result as { fieldsFound: number; fieldsSaved: number };
  }

  async function extract(file: FileInput) {
    if (busy) return;
    setBusy(file.id); setMessage(""); setError(""); setFailures([]);
    try {
      const result = await requestSuggestions(file);
      setMessage(`${file.original_filename}: ${result.fieldsFound} suggested fields found; ${result.fieldsSaved} saved. All suggestions require review.`);
      router.refresh();
    } catch (err) {
      setError(`${file.original_filename}: ${err instanceof Error ? err.message : "Field extraction failed."}`);
    } finally { setBusy(null); }
  }

  async function extractBatch() {
    if (busy || !readyFiles.length) return;
    setBusy("batch"); setMessage(""); setError(""); setFailures([]);
    let completed = 0;
    let found = 0;
    let saved = 0;
    const failed: string[] = [];
    for (const file of readyFiles) {
      setProgress(`Suggesting fields · ${file.original_filename} · ${completed}/${readyFiles.length} files done`);
      try {
        const result = await requestSuggestions(file);
        found += result.fieldsFound;
        saved += result.fieldsSaved;
      } catch (err) {
        failed.push(`${file.original_filename}: ${err instanceof Error ? err.message : "Field extraction failed."}`);
      }
      completed++;
      setProgress(`Processed ${completed} of ${readyFiles.length} eligible files`);
    }
    setFailures(failed);
    if (failed.length) {
      setError(`${failed.length} file(s) could not be processed. Other files were completed; retry them individually after resolving the issue.`);
    } else {
      setMessage(`Batch complete: ${readyFiles.length} files processed, ${found} values found, ${saved} fields saved. All suggestions require manual review.`);
    }
    router.refresh();
    setBusy(null);
  }

  return <details className="panel optional-panel">
    <summary>
      <span className="step-kicker">Optional alternative</span>
      <strong>Free rule-based field suggestions (no AI)</strong>
      <span className="muted"> — finds clearly labeled values in selectable text without using AI or free AI pages. Use this instead of Step 3 AI extraction if you prefer.</span>
    </summary>
    <div className="optional-body">
    <p className="muted">Finds clearly labeled invoice, purchase-order, and contract values in selectable PDF text. No AI or OCR is used. Every suggestion is marked for manual review; ambiguous values are left blank.</p>
    <div className="cards" style={{ marginBottom: 16 }}>
      <div><span className="muted">Ready for suggestions</span><h3>{readyFiles.length}</h3></div>
      <div><span className="muted">Skipped</span><h3>{skippedFiles}</h3></div>
      <div><span className="muted">Total files</span><h3>{files.length}</h3></div>
    </div>
    <div className="actions" style={{ marginBottom: 14 }}>
      <button className="secondary" type="button" disabled={!!busy || readyFiles.length === 0} onClick={extractBatch}>
        {busy === "batch" ? "Processing batch…" : "Suggest fields for all ready files"}
      </button>
      <span className="muted">Processes files one at a time; corrected fields are preserved.</span>
    </div>
    {files.map(file => {
      const state = getRuleExtractionReadiness(file);
      const reason = !state.supported ? "Choose Invoice, Contract, or Purchase Order" : !state.complete ? "Extract text from every page first" : "Ready";
      return <div className="sheet-row" key={file.id}>
        <div>
          <strong>{file.original_filename}</strong>
          <small className="muted"> · {(file.document_type || "unknown").replaceAll("_", " ")} · {reason}</small>
        </div>
        <button className="secondary" type="button" disabled={!!busy || !state.ready} onClick={() => extract(file)}>
          {busy === file.id ? "Extracting…" : "Suggest fields"}
        </button>
      </div>;
    })}
    {progress && <p className="notice" role="status">{progress}</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {failures.length > 0 && <ul>{failures.map((failure, index) => <li key={index}>{failure}</li>)}</ul>}
    </div>
  </details>;
}
