"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PDFDocument } from "pdf-lib";
import { createClient } from "@/lib/supabase/client";
import { DOCUMENT_TYPES, detectDocumentType, MAX_FILE_BYTES, MAX_FILES_PER_BATCH, MAX_PAGES_PER_BATCH, MAX_PAGES_PER_FILE, type DocumentType } from "@/lib/document-types";

type DuplicateFile = { hash: string; existingFilename: string; jobId: string };

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function sha256Hex(buffer: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export default function UploadPanel({ freePagesRemaining, paidLaunchEnabled = false }: { freePagesRemaining: number; paidLaunchEnabled?: boolean }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [documentTypes, setDocumentTypes] = useState<DocumentType[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [duplicateCheck, setDuplicateCheck] = useState<DuplicateFile[] | null>(null);
  const [selectionPages, setSelectionPages] = useState<number | null>(null);
  const [selectionChecking, setSelectionChecking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!files.length) {
      setSelectionPages(null);
      setSelectionChecking(false);
      return;
    }
    setSelectionChecking(true);
    setSelectionPages(null);
    (async () => {
      let total = 0;
      try {
        for (const file of files) {
          if (!file.name.toLowerCase().endsWith(".pdf")) throw new Error("invalid");
          const bytes = await file.arrayBuffer();
          const pdf = await PDFDocument.load(bytes);
          total += pdf.getPageCount();
        }
        if (!cancelled) setSelectionPages(total);
      } catch {
        if (!cancelled) setSelectionPages(null);
      } finally {
        if (!cancelled) setSelectionChecking(false);
      }
    })();
    return () => { cancelled = true; };
  }, [files]);

  const freeLimitExceeded = !paidLaunchEnabled && selectionPages !== null && selectionPages > freePagesRemaining;

  function addFiles(incoming: File[]) {
    if (!incoming.length) return;
    setError("");
    setMessage("");
    setDuplicateCheck(null);
    const next = [...files, ...incoming];
    if (next.length > MAX_FILES_PER_BATCH) {
      setError(`A batch can contain at most ${MAX_FILES_PER_BATCH} PDF files. Remove ${next.length - MAX_FILES_PER_BATCH} file(s) to continue.`);
    }
    const limited = next.slice(0, MAX_FILES_PER_BATCH);
    setFiles(limited);
    setDocumentTypes(limited.map((file, index) => documentTypes[index] || detectDocumentType(file.name)));
  }

  function removeFile(index: number) {
    setFiles(current => current.filter((_, i) => i !== index));
    setDocumentTypes(current => current.filter((_, i) => i !== index));
    setError("");
    setDuplicateCheck(null);
  }

  async function upload(options: { allowDuplicates?: boolean; skipHashes?: string[] } = {}) {
    if (!files.length || busy) return;
    setBusy(true);
    setProgress(2);
    setMessage("Checking PDF files…");
    setError("");
    setDuplicateCheck(null);
    let jobId: string | undefined;
    try {
      const skipped = new Set((options.skipHashes || []).map(hash => hash.toLowerCase()));
      const selectedMeta: Array<{ file: File; name: string; size: number; pageCount: number; hash: string; documentType: DocumentType }> = [];
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        setProgress(2 + Math.round(((index + 1) / files.length) * 10));
        setMessage(`Checking ${file.name}…`);
        if (file.size <= 0 || file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: file must be between 1 byte and 30 MB.`);
        if (!file.name.toLowerCase().endsWith(".pdf")) throw new Error(`${file.name}: only PDF files are supported.`);
        const bytes = await file.arrayBuffer();
        const hash = await sha256Hex(bytes.slice(0));
        if (skipped.has(hash)) continue;
        if (new TextDecoder().decode(new Uint8Array(bytes).slice(0, 5)) !== "%PDF-") throw new Error(`${file.name}: invalid PDF file.`);
        let pageCount = 0;
        try {
          const pdf = await PDFDocument.load(bytes);
          pageCount = pdf.getPageCount();
        } catch {
          throw new Error(`${file.name}: password-protected or damaged PDFs are not supported.`);
        }
        if (pageCount < 1 || pageCount > MAX_PAGES_PER_FILE) throw new Error(`${file.name}: PDF must contain 1–100 pages. This file has ${pageCount}.`);
        selectedMeta.push({
          file,
          name: file.name,
          size: file.size,
          pageCount,
          hash,
          documentType: documentTypes[index] || detectDocumentType(file.name),
        });
      }
      if (!selectedMeta.length) throw new Error("All selected files are duplicates of previous uploads. Choose different files or upload them anyway.");
      const totalPages = selectedMeta.reduce((sum, item) => sum + item.pageCount, 0);
      if (totalPages > MAX_PAGES_PER_BATCH) throw new Error("A batch can contain at most 500 pages.");
      if (!paidLaunchEnabled && totalPages > freePagesRemaining) {
        throw new Error(`This selection has ${totalPages} page${totalPages === 1 ? "" : "s"}, but your account has ${freePagesRemaining} free AI page${freePagesRemaining === 1 ? "" : "s"} left today. Remove files to fit within ${freePagesRemaining} page${freePagesRemaining === 1 ? "" : "s"}, or try again after the allowance resets at 00:00 UTC.`);
      }

      setProgress(16);
      setMessage("Preparing secure uploads…");
      const initResponse = await fetch("/api/documents/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          files: selectedMeta.map(item => ({ name: item.name, size: item.size, pageCount: item.pageCount, hash: item.hash })),
          allowDuplicates: Boolean(options.allowDuplicates),
        }),
      });
      const init = await initResponse.json();
      if (initResponse.status === 409 && init.code === "DUPLICATE_FILES") {
        setDuplicateCheck(Array.isArray(init.duplicates) ? init.duplicates : []);
        setMessage("");
        setProgress(0);
        return;
      }
      if (!initResponse.ok) throw new Error(init.error || "Could not prepare uploads.");
      jobId = init.jobId;

      const supabase = createClient();
      for (let i = 0; i < selectedMeta.length; i++) {
        setMessage(`Uploading ${i + 1} of ${selectedMeta.length} · ${selectedMeta[i].name}`);
        setProgress(20 + Math.round((i / selectedMeta.length) * 60));
        const target = init.uploads[i];
        const { error: uploadError } = await supabase.storage.from("private-documents").uploadToSignedUrl(target.path, target.token, selectedMeta[i].file, { contentType: "application/pdf" });
        if (uploadError) throw new Error(`${selectedMeta[i].name}: ${uploadError.message}`);
      }

      setProgress(84);
      setMessage("Verifying PDFs and creating your batch…");
      const finalizeResponse = await fetch("/api/documents/upload/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          files: selectedMeta.map((item, i) => ({
            name: item.name,
            size: item.size,
            pageCount: item.pageCount,
            hash: item.hash,
            path: init.uploads[i].path,
            documentType: item.documentType,
          })),
        }),
      });
      const finalized = await finalizeResponse.json();
      if (!finalizeResponse.ok) throw new Error(finalized.error || "Uploads completed but batch verification failed. Please contact support with batch ID " + jobId);
      setProgress(100);
      setMessage("Upload complete. Opening your workspace…");
      router.push(`/dashboard/${finalized.jobId}`);
    } catch (caught) {
      const reason = caught instanceof Error ? caught.message : "Upload failed.";
      if (jobId) {
        await fetch("/api/documents/upload/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId }) }).catch(() => undefined);
      }
      setError(reason);
      setMessage("");
      setProgress(0);
    } finally {
      setBusy(false);
    }
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);

  return <section className="panel upload-panel">
    <div className="upload-head">
      <div>
        <div className="step-kicker">Step 1 · Upload</div>
        <h2>Upload PDFs</h2>
        <p className="muted">Drop invoices, purchase orders, or contracts here. Processing starts automatically after upload.</p>
      </div>
      {files.length > 0 && !busy && <span className="upload-summary">{files.length} file{files.length === 1 ? "" : "s"} · {formatBytes(totalBytes)}</span>}
    </div>

    {!paidLaunchEnabled && <div className={`upload-quota${freeLimitExceeded ? " upload-quota-warning" : ""}`} role="status">
      <span><strong>{freePagesRemaining} free AI page{freePagesRemaining === 1 ? "" : "s"} left today</strong> <span className="muted">· resets at 00:00 UTC</span></span>
      {files.length > 0 && selectionChecking && <span className="muted">Checking selected page count…</span>}
      {selectionPages !== null && <span className={freeLimitExceeded ? "upload-error-text" : "muted"}>
        Selected: {selectionPages} page{selectionPages === 1 ? "" : "s"}{freeLimitExceeded ? ` — reduce to ${freePagesRemaining} page${freePagesRemaining === 1 ? "" : "s"} or fewer to process now` : " — within today's free AI allowance"}
      </span>}
    </div>}

    <div
      className={`dropzone${dragActive ? " dropzone-active" : ""}${busy ? " dropzone-disabled" : ""}`}
      role="button"
      tabIndex={0}
      onClick={() => { if (!busy) inputRef.current?.click(); }}
      onKeyDown={event => { if (!busy && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); inputRef.current?.click(); } }}
      onDragOver={event => { event.preventDefault(); if (!busy) setDragActive(true); }}
      onDragLeave={() => setDragActive(false)}
      onDrop={event => {
        event.preventDefault();
        setDragActive(false);
        if (busy) return;
        addFiles(Array.from(event.dataTransfer.files || []));
      }}
    >
      <div className="dropzone-icon" aria-hidden="true">⇪</div>
      <div>
        <strong>{dragActive ? "Drop your PDFs to add them" : "Drag & drop PDF files here"}</strong>
        <p className="muted">or <span className="dropzone-link">browse files</span> · PDF only · up to 20 files · 30 MB per file</p>
      </div>
      <input
        ref={inputRef}
        className="visually-hidden"
        type="file"
        accept="application/pdf,.pdf"
        multiple
        disabled={busy}
        onChange={event => {
          addFiles(Array.from(event.target.files || []));
          event.target.value = "";
        }}
      />
    </div>

    {files.length > 0 && <div className="upload-file-list">
      {files.map((file, index) => <div className="upload-file-row" key={`${file.name}-${file.size}-${index}`}>
        <span className="upload-file-index">{index + 1}</span>
        <div className="upload-file-main">
          <strong title={file.name}>{file.name}</strong>
          <small className="muted">{formatBytes(file.size)}</small>
        </div>
        <label className="upload-file-type">
          <span className="visually-hidden">Document type for {file.name}</span>
          <select
            className="input"
            aria-label={`Document type for ${file.name}`}
            disabled={busy}
            value={documentTypes[index] || "unknown"}
            onChange={event => setDocumentTypes(current => current.map((value, i) => i === index ? event.target.value as DocumentType : value))}
          >
            {DOCUMENT_TYPES.map(type => <option key={type} value={type}>{type === "unknown" ? "Select type…" : type.replaceAll("_", " ")}</option>)}
          </select>
        </label>
        <button className="icon-button" type="button" disabled={busy} onClick={() => removeFile(index)} aria-label={`Remove ${file.name}`}>×</button>
      </div>)}
    </div>}

    {duplicateCheck && <div className="duplicate-warning" role="alert">
      <strong>Possible duplicate PDFs</strong>
      <p>These files were already uploaded before. Uploading them again may create duplicate batches and duplicate invoices.</p>
      <ul>
        {duplicateCheck.map(duplicate => <li key={`${duplicate.hash}-${duplicate.jobId}`}>
          <code>{duplicate.existingFilename}</code> — already used in an earlier batch
        </li>)}
      </ul>
      <div className="actions">
        <button className="button" type="button" disabled={busy} onClick={() => void upload({ skipHashes: duplicateCheck.map(item => item.hash) })}>Skip duplicates &amp; upload the rest</button>
        <button className="secondary button-outline" type="button" disabled={busy} onClick={() => void upload({ allowDuplicates: true })}>Upload anyway</button>
        <button className="secondary button-outline" type="button" disabled={busy} onClick={() => setDuplicateCheck(null)}>Cancel</button>
      </div>
    </div>}

    <div className="actions upload-actions">
      <button className="button" type="button" disabled={busy || !files.length || Boolean(duplicateCheck) || selectionChecking || freeLimitExceeded} onClick={() => void upload()}>
        {busy ? message || "Working…" : freeLimitExceeded ? `Too many pages for today's free allowance` : `Upload & process${files.length ? ` ${files.length} PDF${files.length === 1 ? "" : "s"}` : ""}`}
      </button>
      {files.length > 0 && !busy && <button className="secondary button-outline" type="button" onClick={() => { setFiles([]); setDocumentTypes([]); setError(""); setDuplicateCheck(null); }}>Clear all</button>}
      <span className="muted upload-note">No payment required · failed pages are not charged</span>
    </div>

    {busy && <div className="upload-progress" aria-live="polite">
      <div className="progress-track" role="progressbar" aria-label="Upload progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
        <div className="progress-fill" style={{ width: `${Math.max(2, Math.min(100, progress))}%` }} />
      </div>
      <p className="progress-message">{message}</p>
    </div>}
    {error && <p className="notice" role="alert">{error}</p>}
  </section>;
}
