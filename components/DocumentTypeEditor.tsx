"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { DOCUMENT_TYPES, type DocumentType } from "@/lib/document-types";

const labels: Record<DocumentType, string> = {
  commercial_invoice: "Invoice",
  business_contract: "Contract",
  purchase_order: "Purchase Order",
  unknown: "Unknown",
};

export default function DocumentTypeEditor({
  jobId, fileId, filename, documentType, hasSuggestions,
}: {
  jobId: string;
  fileId: string;
  filename: string;
  documentType: DocumentType;
  hasSuggestions: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<DocumentType>(documentType);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => setSelected(documentType), [documentType]);

  async function save() {
    if (busy || hasSuggestions || selected === documentType) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/documents/${jobId}/files/${fileId}/type`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentType: selected }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not update document type.");
      setMessage("Saved");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update document type.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="actions" style={{ marginTop: 10, flexWrap: "wrap" }}>
    <label className="muted" htmlFor={`type-${fileId}`}>Document type</label>
    <select
      id={`type-${fileId}`}
      aria-label={`Document type for ${filename}`}
      value={selected}
      disabled={busy || hasSuggestions}
      onChange={event => { setSelected(event.target.value as DocumentType); setMessage(""); }}
    >
      {DOCUMENT_TYPES.map(type => <option key={type} value={type}>{labels[type]}</option>)}
    </select>
    <button className="secondary" type="button" disabled={busy || hasSuggestions || selected === documentType} onClick={save}>
      {busy ? "Saving…" : "Save type"}
    </button>
    {hasSuggestions && <small className="muted">Type is locked after field suggestions are created.</small>}
    {message && <small className="muted" role="status">{message}</small>}
  </div>;
}
