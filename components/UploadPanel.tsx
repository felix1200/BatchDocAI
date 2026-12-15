"use client";

import { useState } from "react";

type Result = { jobId?: string; totalFiles?: number; totalPages?: number; estimatedCredits?: number; error?: string };

export default function UploadPanel() {
  const [files,setFiles] = useState<FileList | null>(null);
  const [busy,setBusy] = useState(false);
  const [result,setResult] = useState<Result | null>(null);

  async function upload() {
    if (!files?.length) return;
    setBusy(true); setResult(null);
    const body = new FormData();
    Array.from(files).forEach(file=>body.append("files",file));
    try {
      const response = await fetch("/api/documents/upload",{method:"POST",body});
      const data = await response.json();
      setResult(response.ok ? data : {error:data.error || "Upload failed"});
    } catch {
      setResult({error:"Network error. Please try again."});
    } finally { setBusy(false); }
  }

  return <section className="panel">
    <h2>Upload a PDF batch</h2>
    <p className="muted">Up to 20 PDFs per batch · 30 MB per file · 100 pages per file · 500 pages total.</p>
    <input type="file" accept="application/pdf,.pdf" multiple onChange={e=>{setFiles(e.target.files);setResult(null);}} />
    <div className="actions"><button className="button" type="button" disabled={busy || !files?.length} onClick={upload}>{busy ? "Uploading…" : "Upload PDFs"}</button></div>
    {result?.error && <p role="alert" className="notice">{result.error}</p>}
    {result?.jobId && <p role="status" className="notice">Upload complete: {result.totalFiles} files, {result.totalPages} pages. Estimated credits: {result.estimatedCredits}. Job {result.jobId.slice(0,8)}. Processing is not started and credits have not been charged.</p>}
  </section>;
}
