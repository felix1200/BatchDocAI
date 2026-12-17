"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type PageInput = { page_number: number; status: string };
type FileInput = {
  id: string;
  original_filename: string;
  page_count: number;
  document_pages: PageInput[];
};

type Props = { jobId: string; files: FileInput[] };

function chunks<T>(items: T[], size: number) {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

export default function ExtractTextPanel({ jobId, files }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [failedItems, setFailedItems] = useState<string[]>([]);

  const counts = useMemo(() => files.reduce((acc, file) => {
    const pages = file.document_pages || [];
    acc.completed += pages.filter(page => page.status === "completed").length;
    acc.failed += pages.filter(page => page.status === "failed").length;
    acc.pending += Math.max(0, file.page_count - pages.filter(page => page.status === "completed" || page.status === "failed").length);
    return acc;
  }, { completed: 0, failed: 0, pending: 0 }), [files]);

  async function process(mode: "pending" | "failed") {
    if (busy) return;
    const work = files.map(file => ({
      file,
      pages: (file.document_pages || [])
        .filter(page => mode === "failed" ? page.status === "failed" : page.status !== "completed")
        .map(page => page.page_number)
        .sort((a, b) => a - b),
    })).filter(item => item.pages.length > 0);

    const total = work.reduce((sum, item) => sum + item.pages.length, 0);
    if (!total) {
      setProgress(mode === "failed" ? "There are no failed pages to retry." : "All pages are already extracted.");
      return;
    }

    setBusy(true);
    setError("");
    setFailedItems([]);
    let done = 0;
    const failures: string[] = [];

    try {
      for (const item of work) {
        for (const pageChunk of chunks(item.pages, 10)) {
          setProgress(`Processing ${item.file.original_filename} · pages ${pageChunk.join(", ")} · ${done}/${total} done`);
          try {
            const response = await fetch("/api/documents/extract-text", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jobId, fileId: item.file.id, pageNumbers: pageChunk }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Text extraction failed.");
            done += result.processedPages || pageChunk.length;
          } catch (err) {
            const reason = err instanceof Error ? err.message : "Text extraction failed.";
            failures.push(`${item.file.original_filename} (pages ${pageChunk.join(", ")}): ${reason}`);
          }
          setProgress(`Processed ${done} of ${total} selected pages`);
        }
      }
      setFailedItems(failures);
      if (failures.length) {
        setError(`${failures.length} page group(s) could not be extracted. The failed pages have been marked for retry when the server could save their status.`);
      } else {
        setProgress(`Complete · ${done} pages processed. Already completed pages were skipped. No AI/OCR API was called and no credits were charged.`);
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel">
    <h2>Batch PDF text extraction</h2>
    <p className="muted">Extract selectable text from every PDF in this batch. Already completed pages are skipped; each request processes up to 10 pages. Scanned image-only pages need OCR, which is not enabled. This is free and does not call an AI API or use credits.</p>
    <div className="cards" style={{ marginBottom: 16 }}>
      <div><span className="muted">Completed</span><h3>{counts.completed}</h3></div>
      <div><span className="muted">Pending</span><h3>{counts.pending}</h3></div>
      <div><span className="muted">Failed</span><h3>{counts.failed}</h3></div>
    </div>
    <div className="actions">
      <button className="button" type="button" disabled={busy || counts.pending + counts.failed === 0} onClick={() => process("pending")}>
        {busy ? "Processing…" : "Extract all remaining pages"}
      </button>
      <button className="secondary" type="button" disabled={busy || counts.failed === 0} onClick={() => process("failed")}>
        Retry failed pages
      </button>
    </div>
    {progress && <p className="notice" role="status">{progress}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {failedItems.length > 0 && <ul>{failedItems.map((item, index) => <li key={index}>{item}</li>)}</ul>}
  </section>;
}
