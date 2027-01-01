"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

export type ReviewField = {
  id:string; filename:string; documentType:string; fieldKey:string; value:string; sourcePage:number|null;
  evidence:string|null; confidence:number|null; reviewRequired:boolean; corrected:boolean;
};

const typeLabels:Record<string,string> = {
  commercial_invoice:"Invoice",
  business_contract:"Contract",
  purchase_order:"Purchase Order",
  unknown:"Unknown",
};

export default function ReviewFields({jobId,fields,ocrEnabled}:{jobId:string;fields:ReviewField[];ocrEnabled:boolean}) {
  const router=useRouter();
  const [values,setValues]=useState<Record<string,string>>(()=>Object.fromEntries(fields.map(f=>[f.id,f.value])));
  useEffect(()=>{setValues(Object.fromEntries(fields.map(f=>[f.id,f.value])));},[fields]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [typeFilter,setTypeFilter]=useState("all");
  const [statusFilter,setStatusFilter]=useState("all");

  const visibleFields=useMemo(()=>fields.filter(field=>{
    const matchesType=typeFilter==="all" || field.documentType===typeFilter;
    const matchesStatus=statusFilter==="all"
      || (statusFilter==="needs_review" && field.reviewRequired && !field.corrected)
      || (statusFilter==="corrected" && field.corrected)
      || (statusFilter==="ready" && !field.reviewRequired && !field.corrected);
    return matchesType && matchesStatus;
  }),[fields,typeFilter,statusFilter]);

  async function save() {
    const updates=fields.filter(f=>values[f.id]!==f.value).map(f=>({id:f.id,value:values[f.id]}));
    if(!updates.length){setMessage("No changes to save.");return;}
    setBusy(true);setMessage("");
    try {
      const response=await fetch("/api/documents/"+jobId+"/review",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({updates})});
      const data=await response.json();
      setMessage(response.ok?"Saved "+data.updated+" corrected fields.":data.error||"Could not save changes.");
      if(response.ok) router.refresh();
    } catch {setMessage("Network error while saving changes.");}
    finally {setBusy(false);}
  }

  if(!fields.length) return <p className="muted">No field suggestions yet. Extract selectable PDF text first, then use “Suggest fields” above.{ocrEnabled?" For scanned pages, run OCR first.":" Scanned PDFs require OCR, which is not configured."}</p>;

  return <div>
    <div className="actions" style={{justifyContent:"space-between",flexWrap:"wrap",marginBottom:16}}>
      <div className="actions" style={{flexWrap:"wrap"}}>
        <label className="muted">Document type{" "}
          <select className="input" value={typeFilter} onChange={e=>setTypeFilter(e.target.value)} aria-label="Filter by document type">
            <option value="all">All types</option>
            <option value="commercial_invoice">Invoice</option>
            <option value="business_contract">Contract</option>
            <option value="purchase_order">Purchase Order</option>
            <option value="unknown">Unknown</option>
          </select>
        </label>
        <label className="muted">Review status{" "}
          <select className="input" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} aria-label="Filter by review status">
            <option value="all">All fields</option>
            <option value="needs_review">Needs review</option>
            <option value="corrected">Corrected</option>
            <option value="ready">No review flagged</option>
          </select>
        </label>
      </div>
      <span className="muted" aria-live="polite">Showing {visibleFields.length} of {fields.length} fields</span>
    </div>
    {visibleFields.length ? <div className="review-list">{visibleFields.map(field=><div className="review-field" key={field.id}>
      <div className="review-meta"><strong>{field.fieldKey.replaceAll("_"," ")}</strong><span>{field.filename} · {typeLabels[field.documentType]||"Unknown"} · Page {field.sourcePage??"—"}</span></div>
      <input className="input" value={values[field.id]??""} onChange={e=>setValues(current=>({...current,[field.id]:e.target.value}))} aria-label={field.fieldKey}/>
      {field.evidence&&<p className="evidence">Evidence: “{field.evidence}”</p>}
      <p className="notice">{field.corrected?"Corrected by user":field.reviewRequired?"Needs review":"Confidence: "+(field.confidence===null?"not provided":Math.round(field.confidence*100)+"%")}</p>
    </div>)}</div> : <p className="muted">No fields match these filters. Try another document type or review status.</p>}
    <div className="actions"><button className="button" type="button" disabled={busy} onClick={save}>{busy?"Saving…":"Save corrections"}</button></div>
    {message&&<p className="notice" role="status">{message}</p>}
  </div>;
}
