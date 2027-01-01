"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PDFDocument } from "pdf-lib";
import { createClient } from "@/lib/supabase/client";
import { DOCUMENT_TYPES, detectDocumentType, MAX_FILE_BYTES, MAX_FILES_PER_BATCH, MAX_PAGES_PER_BATCH, MAX_PAGES_PER_FILE, type DocumentType } from "@/lib/document-types";

type Result = { jobId?: string; totalFiles?: number; totalPages?: number; estimatedCredits?: number; error?: string };

export default function UploadPanel() {
  const router=useRouter();
  const [files,setFiles] = useState<File[]>([]);
  const [documentTypes,setDocumentTypes] = useState<DocumentType[]>([]);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [result,setResult] = useState<Result | null>(null);

  async function upload() {
    if (!files.length) return;
    setBusy(true); setResult(null); setMessage("Checking PDF files…");
    let jobId:string|undefined;
    try {
      const selected=files;
      if(selected.length>MAX_FILES_PER_BATCH) throw new Error(`A batch can contain at most ${MAX_FILES_PER_BATCH} files.`);
      const metadata=[];
      let totalPages=0;
      for(const file of selected) {
        if(file.size<=0 || file.size>MAX_FILE_BYTES) throw new Error(`${file.name}: file must be 1 byte to 30 MB.`);
        if(!file.name.toLowerCase().endsWith(".pdf")) throw new Error(`${file.name}: only PDF files are supported.`);
        if((await file.slice(0,5).text())!=="%PDF-") throw new Error(`${file.name}: invalid PDF file.`);
        const pdf=await PDFDocument.load(await file.arrayBuffer());
        const pageCount=pdf.getPageCount();
        if(pageCount<1 || pageCount>MAX_PAGES_PER_FILE) throw new Error(`${file.name}: PDF must contain 1–100 pages.`);
        totalPages+=pageCount;
        if(totalPages>MAX_PAGES_PER_BATCH) throw new Error("A batch can contain at most 500 pages.");
        metadata.push({name:file.name,size:file.size,pageCount,documentType:documentTypes[metadata.length] || detectDocumentType(file.name)});
      }

      setMessage("Preparing secure private uploads…");
      const initResponse=await fetch("/api/documents/upload",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({files:metadata})});
      const init=await initResponse.json();
      if(!initResponse.ok) throw new Error(init.error||"Could not prepare uploads.");
      jobId=init.jobId;

      const supabase=createClient();
      for(let i=0;i<selected.length;i++) {
        setMessage(`Uploading PDF ${i+1} of ${selected.length}…`);
        const target=init.uploads[i];
        const {error}=await supabase.storage.from("private-documents").uploadToSignedUrl(target.path,target.token,selected[i],{contentType:"application/pdf"});
        if(error) throw new Error(`${selected[i].name}: ${error.message}`);
      }

      setMessage("Verifying uploads and saving batch records…");
      const finalizeResponse=await fetch("/api/documents/upload/finalize",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jobId,files:init.uploads.map((u:{name:string;size:number;pageCount:number;path:string},i:number)=>({name:u.name,size:u.size,pageCount:u.pageCount,path:u.path,documentType:documentTypes[i] || detectDocumentType(u.name)}))})});
      const finalized=await finalizeResponse.json();
      if(!finalizeResponse.ok) throw new Error(finalized.error||"Uploads completed but batch verification failed. Please contact support with batch ID "+jobId);
      setResult(finalized);
      setMessage("");
      router.push(`/dashboard/${finalized.jobId}`);
    } catch(error) {
      const reason=error instanceof Error?error.message:"Upload failed.";
      if(jobId) {
        await fetch("/api/documents/upload/cancel",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jobId})}).catch(()=>undefined);
      }
      setResult({error:reason});
      setMessage("");
    } finally { setBusy(false); }
  }

  return <section className="panel">
    <h2>Upload a PDF batch</h2>
    <p className="muted">Up to 20 PDFs per batch · 30 MB per file · 100 pages per file · 500 pages total. Files upload directly to private storage; they do not pass through the app server.</p>
    <ol className="upload-steps">
      <li><strong>Choose PDF files</strong> using the file picker below.</li>
      <li><strong>Confirm the document type</strong> for each file (Invoice, Contract, or Purchase Order).</li>
      <li><strong>Click Upload PDFs.</strong> You will be taken to the batch workspace where text is prepared automatically.</li>
    </ol>
    <input type="file" accept="application/pdf,.pdf" multiple disabled={busy} onChange={e=>{const selected=Array.from(e.target.files||[]);setFiles(selected);setDocumentTypes(selected.map(file=>detectDocumentType(file.name)));setResult(null);}} />
    {files.map((file,index)=><div className="sheet-row" key={`${file.name}-${file.size}-${index}`}><div><strong>{file.name}</strong><small className="muted"> · Choose document type</small></div><select aria-label={`Document type for ${file.name}`} disabled={busy} value={documentTypes[index]||"unknown"} onChange={e=>setDocumentTypes(current=>current.map((value,i)=>i===index?e.target.value as DocumentType:value))}>{DOCUMENT_TYPES.map(type=><option key={type} value={type}>{type.replaceAll("_"," ")}</option>)}</select></div>)}
    <div className="actions"><button className="button" type="button" disabled={busy || !files.length} onClick={upload}>{busy ? "Working…" : "Upload PDFs"}</button></div>
    {message && <p className="notice" role="status">{message}</p>}
    {result?.error && <p role="alert" className="notice">{result.error}</p>}
    {result?.jobId && <p role="status" className="notice">Upload complete: {result.totalFiles} files, {result.totalPages} pages. Estimated credits: {result.estimatedCredits}. Job {result.jobId.slice(0,8)}. Automatic text extraction will start on the batch details page; AI extraction stays paused until you start it in Step 3. No credits have been charged yet.</p>}
  </section>;
}
