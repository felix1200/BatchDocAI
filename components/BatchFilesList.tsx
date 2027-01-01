"use client";

import { useMemo, useState } from "react";
import DocumentTypeEditor from "@/components/DocumentTypeEditor";
import type { DocumentType } from "@/lib/document-types";

type BatchFile = {
  id:string; original_filename:string; file_size:number; page_count:number;
  document_type:string|null; status:string;
  document_extractions:{id:string}[] | null;
  document_pages:{page_number:number;status:string;extracted_text:string|null}[] | null;
};
type Props = {jobId:string;files:BatchFile[]};

function getExtractionState(file:BatchFile) {
  const pages=file.document_pages||[];
  const completed=pages.filter(page=>page.status==="completed").length;
  const failed=pages.filter(page=>page.status==="failed").length;
  const pending=Math.max(0,file.page_count-completed-failed);
  if(failed>0) return {key:"failed",label:"Failed",completed,failed,pending};
  if(completed>=file.page_count && file.page_count>0) return {key:"complete",label:"Text extracted",completed,failed,pending};
  return {key:"pending",label:"Pending",completed,failed,pending};
}
const typeLabels:Record<string,string>={commercial_invoice:"Invoice",business_contract:"Contract",purchase_order:"Purchase Order",unknown:"Unknown"};
const fileStatusLabels:Record<string,string>={uploaded:"Ready",queued:"Queued",processing:"Processing",completed:"Processed",partially_completed:"Partially processed",failed:"Failed"};

export default function BatchFilesList({jobId,files}:Props) {
  const [typeFilter,setTypeFilter]=useState("all");
  const [statusFilter,setStatusFilter]=useState("all");
  const visibleFiles=useMemo(()=>files.filter(file=>{
    const type=file.document_type||"unknown";
    return (typeFilter==="all"||type===typeFilter) && (statusFilter==="all"||getExtractionState(file).key===statusFilter);
  }),[files,typeFilter,statusFilter]);
  const totals=useMemo(()=>files.reduce((acc,file)=>{
    const state=getExtractionState(file);
    acc.completed+=state.completed;acc.failed+=state.failed;acc.pending+=state.pending;
    return acc;
  },{completed:0,failed:0,pending:0}),[files]);

  return <div>
    <div className="cards" style={{marginBottom:18}}>
      <div><span className="muted">Pages extracted</span><h3>{totals.completed}</h3></div>
      <div><span className="muted">Pages failed</span><h3>{totals.failed}</h3></div>
      <div><span className="muted">Pages pending</span><h3>{totals.pending}</h3></div>
    </div>
    <div className="actions" style={{flexWrap:"wrap",justifyContent:"space-between",marginBottom:14}}>
      <div className="actions" style={{flexWrap:"wrap"}}>
        <label className="muted">Document type{" "}
          <select className="input" aria-label="Filter uploaded files by type" value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}>
            <option value="all">All types</option><option value="commercial_invoice">Invoice</option>
            <option value="business_contract">Contract</option><option value="purchase_order">Purchase Order</option><option value="unknown">Unknown</option>
          </select>
        </label>
        <label className="muted">Text extraction{" "}
          <select className="input" aria-label="Filter uploaded files by extraction status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option><option value="pending">Pending</option>
            <option value="failed">Failed</option><option value="complete">Completed</option>
          </select>
        </label>
      </div>
      <span className="muted" aria-live="polite">Showing {visibleFiles.length} of {files.length} files</span>
    </div>
    {visibleFiles.length ? visibleFiles.map(file=>{
      const state=getExtractionState(file);
      const type=file.document_type||"unknown";
      const suggestions=(file.document_extractions||[]).length;
      return <div className="sheet-row" key={file.id}>
        <div style={{flex:1,minWidth:0}}>
          <span>{file.original_filename}<small className="muted"> · {file.page_count} pages · {Math.ceil(file.file_size/1024)} KB</small></span>
          <DocumentTypeEditor jobId={jobId} fileId={file.id} filename={file.original_filename}
            documentType={type as DocumentType} hasSuggestions={suggestions>0} isUploaded={file.status==="uploaded"}/>
          <small className="muted" style={{display:"block",marginTop:6}}>
            {typeLabels[type]||"Unknown"} · {state.label} · {state.completed}/{file.page_count} pages extracted · {suggestions} suggested fields
            {state.failed>0?" · "+state.failed+" failed":""}
            {state.pending>0?" · "+state.pending+" pending":""}
          </small>
          {(file.document_pages||[]).filter(page=>page.extracted_text?.trim()).slice(0,3).map(page=><details key={page.page_number} style={{marginTop:8}}>
            <summary>Page {page.page_number} extracted text</summary>
            <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:240,overflow:"auto"}}>{page.extracted_text!.slice(0,4000)}</pre>
          </details>)}
        </div>
        <strong>{fileStatusLabels[file.status]||file.status}</strong>
      </div>;
    }) : <p className="muted">No files match these filters. Try another document type or extraction status.</p>}
  </div>;
}
