"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export type ReviewField = {
  id:string; filename:string; fieldKey:string; value:string; sourcePage:number|null;
  evidence:string|null; confidence:number|null; reviewRequired:boolean; corrected:boolean;
};

export default function ReviewFields({jobId,fields}:{jobId:string;fields:ReviewField[]}) {
  const router=useRouter();
  const [values,setValues]=useState<Record<string,string>>(()=>Object.fromEntries(fields.map(f=>[f.id,f.value])));
  useEffect(()=>{setValues(Object.fromEntries(fields.map(f=>[f.id,f.value])));},[fields]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");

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

  if(!fields.length) return <p className="muted">No field suggestions yet. Extract selectable PDF text first, then use “Suggest fields” above. Scanned PDFs require OCR, which is not enabled.</p>;

  return <div>
    <div className="review-list">{fields.map(field=><div className="review-field" key={field.id}>
      <div className="review-meta"><strong>{field.fieldKey.replaceAll("_"," ")}</strong><span>{field.filename} · Page {field.sourcePage??"—"}</span></div>
      <input className="input" value={values[field.id]??""} onChange={e=>setValues(current=>({...current,[field.id]:e.target.value}))} aria-label={field.fieldKey}/>
      {field.evidence&&<p className="evidence">Evidence: “{field.evidence}”</p>}
      <p className="notice">{field.corrected?"Corrected by user":field.reviewRequired?"Needs review":"Confidence: "+(field.confidence===null?"not provided":Math.round(field.confidence*100)+"%")}</p>
    </div>)}</div>
    <div className="actions"><button className="button" type="button" disabled={busy} onClick={save}>{busy?"Saving…":"Save corrections"}</button></div>
    {message&&<p className="notice" role="status">{message}</p>}
  </div>;
}
