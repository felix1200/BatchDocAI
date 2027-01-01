"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type PageInput = {
  page_number: number;
  status: string;
  extracted_text?: string | null;
  ocr_attempts?: number | null;
  ocr_error_code?: string | null;
};
type FileInput = {
  id: string;
  original_filename: string;
  page_count: number;
  document_pages: PageInput[];
};
type Props = { jobId: string; jobStatus: string; files: FileInput[]; ocrEnabled: boolean; aiEnabled: boolean; storageReady: boolean };

function chunks<T>(items: T[], size: number) {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

export default function ExtractTextPanel({ jobId, jobStatus, files, ocrEnabled, aiEnabled, storageReady }: Props) {
  const autoStarted = useRef(false);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [failedItems, setFailedItems] = useState<string[]>([]);

  const counts = useMemo(() => files.reduce((acc, file) => {
    const pages = file.document_pages || [];
    acc.completed += pages.filter(page => page.status === "completed" && Boolean(page.extracted_text?.trim())).length;
    acc.failed += pages.filter(page => page.status === "failed").length;
    acc.pending += Math.max(0, file.page_count - pages.filter(page => page.status === "completed" || page.status === "failed").length);
    acc.emptyText += pages.filter(page => !page.extracted_text?.trim()).length;
    acc.ocrBlocked += pages.filter(page => !page.extracted_text?.trim() && (page.ocr_attempts || 0) >= 3).length;
    return acc;
  }, { completed: 0, failed: 0, pending: 0, emptyText: 0, ocrBlocked: 0 }), [files]);

  async function processText(mode: "pending" | "failed") {
    if (busy || !storageReady) return;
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
          setProgress("Extracting " + item.file.original_filename + " · pages " + pageChunk.join(", ") + " · " + done + "/" + total + " done");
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
            failures.push(item.file.original_filename + " (pages " + pageChunk.join(", ") + "): " + reason);
          }
          setProgress("Processed " + done + " of " + total + " selected pages");
        }
      }
      setFailedItems(failures);
      if (failures.length) setError(failures.length + " page group(s) could not be extracted. Retry failed pages or use OCR for scanned PDFs.");
      else setProgress("Complete · " + done + " pages processed. No AI/OCR API was called and no credits were charged.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function runOcr() {
    if (busy || !ocrEnabled || !storageReady) return;
    setBusy(true);
    setError("");
    setFailedItems([]);
    let calls = 0;
    let processed = 0;
    const failures: string[] = [];
    try {
      const filesNeedingOcr = files.filter(file =>
        (file.document_pages || []).some(page => !page.extracted_text?.trim() && (page.ocr_attempts || 0) < 3)
      );
      for (const file of filesNeedingOcr) {
        let fileDone = false;
        while (!fileDone && calls < 12) {
          calls++;
          setProgress("OCR · " + file.original_filename + " · request " + calls + " · " + processed + " pages recognized");
          const response = await fetch("/api/documents/ocr", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jobId, fileId: file.id }),
          });
          const result = await response.json();
          if (!response.ok) {
            failures.push(file.original_filename + ": " + (result.error || "OCR request failed"));
            break;
          }
          processed += result.processedPages || 0;
          if (result.failedPages > 0) {
            failures.push(file.original_filename + ": OCR could not read " + result.failedPages + " page(s). Retry later or review the PDF manually.");
            break;
          }
          fileDone = Boolean(result.done);
          if (result.blockedPages > 0) {
            failures.push(file.original_filename + ": " + result.blockedPages + " page(s) reached the OCR retry limit.");
            break;
          }
        }
        if (calls >= 12) break;
      }
      if (failures.length) {
        setFailedItems(failures);
        setError("Some pages still need attention. No credits were charged for OCR.");
      } else if (calls >= 12) {
        setProgress("OCR paused safely after 12 requests. Select Run OCR again to continue.");
      } else {
        setProgress("OCR complete · " + processed + " page(s) recognized. You can now run AI field extraction.");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "OCR failed. No credits were charged.");
    } finally {
      setBusy(false);
    }
  }


  async function autoProcess() {
    if (autoStarted.current || busy || !storageReady || jobStatus !== "uploaded") return;
    autoStarted.current = true;
    setBusy(true);
    setError("");
    setFailedItems([]);
    try {
      for (const file of files) {
        const pending = (file.document_pages || []).filter(page => page.status !== "completed")
          .map(page => page.page_number).sort((a,b) => a-b);
        for (const pageChunk of chunks(pending, 10)) {
          setProgress("Automatic processing · extracting text from " + file.original_filename + " · pages " + pageChunk.join(", "));
          const response = await fetch("/api/documents/extract-text", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jobId, fileId: file.id, pageNumbers: pageChunk }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "PDF text extraction failed.");
        }
      }
      if (ocrEnabled) {
        const filesNeedingOcr = files.filter(file =>
          (file.document_pages || []).some(page => !page.extracted_text?.trim() && (page.ocr_attempts || 0) < 3)
        );
        for (const file of filesNeedingOcr) {
          let done = false;
          let calls = 0;
          while (!done && calls < 100) {
            calls++;
            setProgress("Automatic OCR · " + file.original_filename + " · request " + calls);
            const response = await fetch("/api/documents/ocr", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jobId, fileId: file.id }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Scanned-page OCR failed.");
            if (result.failedPages > 0 || result.blockedPages > 0) throw new Error(file.original_filename + ": " + (result.message || "Some scanned pages need manual review."));
            done = Boolean(result.done);
          }
          if (!done) throw new Error("OCR paused after 100 requests. Refresh and select Run OCR to continue.");
        }
      }
      if (!aiEnabled) throw new Error("Text preparation is complete, but AI extraction is not configured. Please contact support.");
      for (let call = 1; call <= 25; call++) {
        setProgress("Automatic AI extraction · step " + call);
        const response = await fetch("/api/documents/ai-process", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "AI extraction failed.");
        if (result.done) {
          setProgress("Automatic processing complete · " + result.completedPages + " pages completed · " + result.failedPages + " failed.");
          router.refresh();
          return;
        }
        setProgress("AI extraction · " + result.completedPages + " completed · " + result.pendingPages + " remaining");
      }
      setProgress("Text and OCR preparation completed. AI processing is safely paused; refresh and select Continue AI extraction.");
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Automatic processing failed.";
      setError(reason + " You can retry the relevant stage below; completed pages will be skipped.");
      setProgress("Automatic processing paused.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  useEffect(() => {
    if (!autoStarted.current && storageReady && jobStatus === "uploaded") void autoProcess();
    // Only freshly uploaded batches start automatically; the ref prevents duplicate runs after refreshes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId, jobStatus, storageReady]);

  return <section className="panel">
    <h2>PDF text extraction & OCR</h2>
    <p className="muted">First extract selectable PDF text for free. Scanned or image-only pages can then be recognized with the configured OCR service. OCR is run in small resumable chunks, and pages already containing text are skipped.</p>
    <div className="cards" style={{ marginBottom: 16 }}>
      <div><span className="muted">Text-ready pages</span><h3>{counts.completed}</h3></div>
      <div><span className="muted">Pending / failed</span><h3>{counts.pending + counts.failed}</h3></div>
      <div><span className="muted">Pages needing OCR</span><h3>{counts.emptyText}</h3></div>
    </div>
    <div className="actions">
      <button className="button" type="button" disabled={busy || !storageReady || counts.pending + counts.failed === 0} onClick={() => processText("pending")}>
        {busy ? "Processing…" : "Extract selectable text"}
      </button>
      <button className="secondary" type="button" disabled={busy || !storageReady || counts.failed === 0} onClick={() => processText("failed")}>
        Retry failed text pages
      </button>
      {ocrEnabled && <button className="secondary" type="button" disabled={busy || !storageReady || counts.emptyText <= counts.ocrBlocked} onClick={runOcr}>
        {busy ? "Processing…" : "Run OCR on scanned pages"}
      </button>}
    </div>
    {!storageReady && <p className="notice">Server-side document storage is not configured. Add the server-only SUPABASE_SECRET_KEY environment variable before extracting PDF text, running OCR, or AI processing.</p>}
    {storageReady && !ocrEnabled && counts.emptyText > 0 && <p className="notice">OCR is not configured. Add the server-side OCR environment variables to enable scanned-PDF recognition.</p>}
    {counts.ocrBlocked > 0 && <p className="notice">{counts.ocrBlocked} page(s) have reached the automatic OCR retry limit and need manual review.</p>}
    {progress && <p className="notice" role="status">{progress}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {failedItems.length > 0 && <ul>{failedItems.map((item, index) => <li key={index}>{item}</li>)}</ul>}
  </section>;
}
