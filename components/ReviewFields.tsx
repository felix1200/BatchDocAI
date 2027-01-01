"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { fieldLabel } from "@/lib/export/summary";

export type ReviewDocument = {
  id: string;
  filename: string;
  documentType: string;
  pdfUrl: string | null;
  pageCount: number;
};

export type ReviewField = {
  id: string;
  fileId: string;
  filename: string;
  documentType: string;
  fieldKey: string;
  value: string;
  sourcePage: number | null;
  evidence: string | null;
  confidence: number | null;
  reviewRequired: boolean;
  corrected: boolean;
};

const typeLabels: Record<string, string> = {
  commercial_invoice: "Invoice",
  business_contract: "Contract",
  purchase_order: "Purchase Order",
  unknown: "Unknown",
};

const statusFilters = [
  { key: "all", label: "All fields" },
  { key: "needs_review", label: "Needs review" },
  { key: "low_confidence", label: "Low confidence" },
  { key: "missing", label: "Empty" },
  { key: "corrected", label: "Corrected" },
] as const;

type StatusFilter = typeof statusFilters[number]["key"];

function confidenceTone(confidence: number | null) {
  if (confidence === null) return "neutral";
  if (confidence >= 0.9) return "high";
  if (confidence >= 0.75) return "medium";
  return "low";
}

export default function ReviewFields({ jobId, fields, documents, ocrEnabled }: {
  jobId: string;
  fields: ReviewField[];
  documents: ReviewDocument[];
  ocrEnabled: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map(f => [f.id, f.value])));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [documentFilter, setDocumentFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [activeFieldId, setActiveFieldId] = useState<string | null>(() => fields.find(f => f.sourcePage)?.id ?? fields[0]?.id ?? null);
  const [activeDocumentId, setActiveDocumentId] = useState<string>(() => {
    const first = fields.find(f => f.sourcePage) ?? fields[0];
    return first?.fileId ?? documents[0]?.id ?? "";
  });
  const [activePage, setActivePage] = useState<number>(() => {
    const first = fields.find(f => f.sourcePage) ?? fields[0];
    return first?.sourcePage ?? 1;
  });

  useEffect(() => {
    setValues(Object.fromEntries(fields.map(f => [f.id, f.value])));
  }, [fields]);

  const activeField = useMemo(
    () => fields.find(f => f.id === activeFieldId) ?? fields[0] ?? null,
    [fields, activeFieldId],
  );
  const activeDocument = useMemo(
    () => documents.find(d => d.id === activeDocumentId) ?? documents.find(d => d.id === activeField?.fileId) ?? documents[0] ?? null,
    [documents, activeDocumentId, activeField],
  );

  function selectField(field: ReviewField) {
    setActiveFieldId(field.id);
    setActiveDocumentId(field.fileId);
    setActivePage(field.sourcePage ?? 1);
  }

  const counts = useMemo(() => ({
    all: fields.length,
    needs_review: fields.filter(f => f.reviewRequired && !f.corrected).length,
    low_confidence: fields.filter(f => f.confidence !== null && f.confidence < 0.8).length,
    missing: fields.filter(f => !(values[f.id] ?? "").trim()).length,
    corrected: fields.filter(f => f.corrected).length,
  }), [fields, values]);

  const visibleFields = useMemo(() => fields.filter(field => {
    if (documentFilter !== "all" && field.fileId !== documentFilter) return false;
    const value = values[field.id] ?? "";
    if (statusFilter === "needs_review" && !(field.reviewRequired && !field.corrected)) return false;
    if (statusFilter === "low_confidence" && !(field.confidence !== null && field.confidence < 0.8)) return false;
    if (statusFilter === "missing" && value.trim() !== "") return false;
    if (statusFilter === "corrected" && !field.corrected) return false;
    const query = search.trim().toLowerCase();
    if (query && ![fieldLabel(field.fieldKey), field.fieldKey, value, field.evidence ?? "", field.filename].some(text => text.toLowerCase().includes(query))) return false;
    return true;
  }), [fields, values, documentFilter, statusFilter, search]);

  const dirtyFields = fields.filter(f => values[f.id] !== f.value);
  const dirtyCount = dirtyFields.length;

  async function save() {
    const updates = dirtyFields.map(f => ({ id: f.id, value: values[f.id] }));
    if (!updates.length) {
      setMessage("No changes to save.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/documents/${jobId}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const data = await response.json();
      setMessage(response.ok ? `Saved ${data.updated} corrected field${data.updated === 1 ? "" : "s"}.` : data.error || "Could not save changes.");
      if (response.ok) router.refresh();
    } catch {
      setMessage("Network error while saving changes.");
    } finally {
      setBusy(false);
    }
  }

  if (!fields.length) {
    return <p className="muted">No field suggestions yet. Extract selectable PDF text first, then use “Suggest fields” above.{ocrEnabled ? " For scanned pages, run OCR first." : " Scanned PDFs require OCR, which is not configured."}</p>;
  }

  const documentPageCount = activeDocument?.pageCount || 1;
  const safePage = Math.min(Math.max(1, activePage), documentPageCount);

  return <div className="review-workspace">
    <aside className="review-source">
      <div className="source-card">
        <div className="source-head">
          <div>
            <div className="step-kicker">Original document</div>
            <strong className="source-filename" title={activeDocument?.filename}>{activeDocument?.filename || "No document"}</strong>
            {activeDocument && <span className="muted source-type">{typeLabels[activeDocument.documentType] || activeDocument.documentType}</span>}
          </div>
          {documents.length > 1 && <select className="input source-doc-select" value={activeDocument?.id || ""} aria-label="Choose source document" onChange={event => {
            const docId = event.target.value;
            setActiveDocumentId(docId);
            const firstField = fields.find(f => f.fileId === docId);
            setActiveFieldId(firstField?.id ?? null);
            setActivePage(firstField?.sourcePage ?? 1);
          }}>
            {documents.map(document => <option key={document.id} value={document.id}>{document.filename}</option>)}
          </select>}
        </div>
        <div className="source-toolbar">
          <button className="secondary button-outline small-button" type="button" disabled={safePage <= 1} onClick={() => setActivePage(page => Math.max(1, page - 1))}>← Prev</button>
          <span className="muted">Page {safePage} of {documentPageCount}</span>
          <button className="secondary button-outline small-button" type="button" disabled={safePage >= documentPageCount} onClick={() => setActivePage(page => Math.min(documentPageCount, page + 1))}>Next →</button>
          {activeDocument?.pdfUrl && <a className="secondary small-link" href={activeDocument.pdfUrl} target="_blank" rel="noreferrer">Open PDF ↗</a>}
        </div>
        {activeDocument?.pdfUrl
          ? <iframe
              key={`${activeDocument.id}-${safePage}`}
              className="pdf-frame"
              title={`${activeDocument.filename} page ${safePage}`}
              src={`${activeDocument.pdfUrl}#page=${safePage}&view=FitH&navpanes=0`}
            />
          : <div className="pdf-empty">
              <strong>Preview unavailable</strong>
              <p className="muted">We could not load a signed preview link. You can still review using the evidence excerpts and extracted values.</p>
            </div>}
      </div>
      <div className="evidence-card" aria-live="polite">
        <div className="evidence-head">
          <span className="step-kicker">Source evidence</span>
          {activeField && <span className="badge">{activeField.sourcePage ? `Page ${activeField.sourcePage}` : "No page"}</span>}
        </div>
        {activeField ? <>
          <div className="evidence-field-name">{fieldLabel(activeField.fieldKey)}</div>
          {activeField.evidence
            ? <blockquote className="evidence-quote"><mark>{activeField.evidence}</mark></blockquote>
            : <p className="muted">No evidence text was returned for this field. Please compare the value with the source document.</p>}
        </> : <p className="muted">Click any field to jump to its source page and highlight its evidence.</p>}
      </div>
    </aside>

    <div className="review-editor">
      <div className="review-toolbar">
        <div className="filter-chips" role="tablist" aria-label="Filter fields">
          {statusFilters.map(filter => <button
            key={filter.key}
            type="button"
            role="tab"
            aria-selected={statusFilter === filter.key}
            className={`filter-chip${statusFilter === filter.key ? " filter-chip-active" : ""}`}
            onClick={() => setStatusFilter(filter.key)}
          >
            {filter.label} <span>{counts[filter.key]}</span>
          </button>)}
        </div>
        <div className="review-toolbar-row">
          {documents.length > 1 && <select className="input" value={documentFilter} aria-label="Filter by document" onChange={event => setDocumentFilter(event.target.value)}>
            <option value="all">All documents ({documents.length})</option>
            {documents.map(document => <option key={document.id} value={document.id}>{document.filename}</option>)}
          </select>}
          <input className="input review-search" type="search" placeholder="Search field, value, or evidence…" value={search} onChange={event => setSearch(event.target.value)} aria-label="Search fields" />
        </div>
      </div>

      {visibleFields.length ? <div className="review-list">{visibleFields.map(field => {
        const value = values[field.id] ?? "";
        const empty = !value.trim();
        const lowConfidence = field.confidence !== null && field.confidence < 0.8;
        const active = field.id === activeField?.id;
        return <div
          className={`review-field${active ? " review-field-active" : ""}`}
          key={field.id}
          onClick={() => selectField(field)}
        >
          <div className="review-meta">
            <div>
              <strong>{fieldLabel(field.fieldKey)}</strong>
              <span className="review-field-path">{field.filename} · Page {field.sourcePage ?? "—"}</span>
            </div>
            <div className="field-badges">
              {field.corrected && <span className="badge badge-success">Corrected</span>}
              {!field.corrected && field.reviewRequired && <span className="badge badge-warn">Needs review</span>}
              {lowConfidence && <span className="badge badge-danger">Low confidence</span>}
              {empty && <span className="badge">Empty</span>}
              <span className={`badge badge-${confidenceTone(field.confidence)}`}>
                {field.confidence === null ? "No confidence" : `${Math.round(field.confidence * 100)}%`}
              </span>
            </div>
          </div>
          <div className="review-input-row">
            <input
              className="input"
              value={value}
              placeholder="No value found — enter it manually or leave blank"
              onFocus={() => selectField(field)}
              onChange={event => setValues(current => ({ ...current, [field.id]: event.target.value }))}
              aria-label={fieldLabel(field.fieldKey)}
            />
          </div>
          {field.evidence && <p className="evidence">Evidence: “{field.evidence}”</p>}
        </div>;
      })}</div> : <div className="empty-state">
        <strong>No fields match these filters</strong>
        <p className="muted">Try another filter or clear the search to see all extracted fields.</p>
        <button className="secondary button-outline" type="button" onClick={() => { setStatusFilter("all"); setDocumentFilter("all"); setSearch(""); }}>Reset filters</button>
      </div>}

      <div className="review-savebar">
        <div>
          <strong>{dirtyCount ? `${dirtyCount} unsaved change${dirtyCount === 1 ? "" : "s"}` : "All changes saved"}</strong>
          <span className="muted">Showing {visibleFields.length} of {fields.length} fields · {counts.needs_review} need review</span>
        </div>
        <button className="button" type="button" disabled={busy || dirtyCount === 0} onClick={() => void save()}>{busy ? "Saving…" : "Save corrections"}</button>
      </div>
      {message && <p className="notice" role="status">{message}</p>}
    </div>
  </div>;
}
