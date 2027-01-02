"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { fieldLabel } from "@/lib/export/summary";
import { validateInvoiceArithmetic } from "@/lib/validation/arithmetic";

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
  reviewed: boolean;
};

export type ReviewLineItem = {
  id: string;
  fileId: string;
  filename: string;
  lineIndex: number;
  description: string;
  quantity: string;
  unitPrice: string;
  taxRate: string;
  amount: string;
  sourcePage: number | null;
  evidence: string | null;
  confidence: number | null;
  userCorrected: boolean;
};

type LineItemDraft = { description: string; quantity: string; unitPrice: string; taxRate: string; amount: string };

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

function lineItemDraft(item: ReviewLineItem): LineItemDraft {
  return {
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    taxRate: item.taxRate,
    amount: item.amount,
  };
}

export default function ReviewFields({
  jobId,
  fields,
  lineItems,
  duplicateWarnings,
  documents,
  ocrEnabled,
}: {
  jobId: string;
  fields: ReviewField[];
  lineItems: ReviewLineItem[];
  duplicateWarnings: Record<string, string>;
  documents: ReviewDocument[];
  ocrEnabled: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(fields.map(f => [f.id, f.value])));
  const [lineItemValues, setLineItemValues] = useState<Record<string, LineItemDraft>>(() => Object.fromEntries(lineItems.map(item => [item.id, lineItemDraft(item)])));
  const [reviewedOverrides, setReviewedOverrides] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [documentFilter, setDocumentFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [activeFieldId, setActiveFieldId] = useState<string | null>(() => fields.find(f => f.sourcePage)?.id ?? fields[0]?.id ?? null);
  const [activeLineItemId, setActiveLineItemId] = useState<string | null>(null);
  const [activeDocumentId, setActiveDocumentId] = useState<string>(() => {
    const first = fields.find(f => f.sourcePage) ?? fields[0];
    return first?.fileId ?? lineItems[0]?.fileId ?? documents[0]?.id ?? "";
  });
  const [activePage, setActivePage] = useState<number>(() => {
    const first = fields.find(f => f.sourcePage) ?? fields[0];
    return first?.sourcePage ?? lineItems[0]?.sourcePage ?? 1;
  });

  useEffect(() => {
    setValues(Object.fromEntries(fields.map(f => [f.id, f.value])));
    setReviewedOverrides({});
  }, [fields]);

  useEffect(() => {
    setLineItemValues(Object.fromEntries(lineItems.map(item => [item.id, lineItemDraft(item)])));
  }, [lineItems]);

  const isReviewed = (field: ReviewField) => reviewedOverrides[field.id] ?? field.reviewed;

  const activeField = useMemo(
    () => fields.find(f => f.id === activeFieldId) ?? fields[0] ?? null,
    [fields, activeFieldId],
  );
  const activeLineItem = useMemo(
    () => lineItems.find(item => item.id === activeLineItemId) ?? null,
    [lineItems, activeLineItemId],
  );
  const activeDocument = useMemo(
    () => documents.find(d => d.id === activeDocumentId) ?? documents.find(d => d.id === activeField?.fileId) ?? documents[0] ?? null,
    [documents, activeDocumentId, activeField],
  );

  function selectField(field: ReviewField) {
    setActiveFieldId(field.id);
    setActiveLineItemId(null);
    setActiveDocumentId(field.fileId);
    setActivePage(field.sourcePage ?? 1);
  }

  function selectLineItem(item: ReviewLineItem) {
    setActiveLineItemId(item.id);
    setActiveDocumentId(item.fileId);
    setActivePage(item.sourcePage ?? 1);
    setActiveFieldId(null);
  }

  const counts = useMemo(() => ({
    all: fields.length,
    needs_review: fields.filter(f => !(reviewedOverrides[f.id] ?? f.reviewed)).length,
    low_confidence: fields.filter(f => f.confidence !== null && f.confidence < 0.8).length,
    missing: fields.filter(f => !(values[f.id] ?? "").trim()).length,
    corrected: fields.filter(f => f.corrected).length,
  }), [fields, values, reviewedOverrides]);

  const visibleFields = useMemo(() => fields.filter(field => {
    if (documentFilter !== "all" && field.fileId !== documentFilter) return false;
    const value = values[field.id] ?? "";
    if (statusFilter === "needs_review" && (reviewedOverrides[field.id] ?? field.reviewed)) return false;
    if (statusFilter === "low_confidence" && !(field.confidence !== null && field.confidence < 0.8)) return false;
    if (statusFilter === "missing" && value.trim() !== "") return false;
    if (statusFilter === "corrected" && !field.corrected) return false;
    const query = search.trim().toLowerCase();
    if (query && ![fieldLabel(field.fieldKey), field.fieldKey, value, field.evidence ?? "", field.filename].some(text => text.toLowerCase().includes(query))) return false;
    return true;
  }), [fields, values, documentFilter, statusFilter, search, reviewedOverrides]);

  const visibleLineItems = useMemo(() => lineItems.filter(item => {
    if (documentFilter !== "all" && item.fileId !== documentFilter) return false;
    const query = search.trim().toLowerCase();
    if (!query) return true;
    return [item.description, item.filename, item.evidence ?? "", item.amount].some(text => text.toLowerCase().includes(query));
  }), [lineItems, documentFilter, search]);

  const dirtyFields = fields.filter(f => (values[f.id] ?? "") !== f.value);
  const dirtyLineItems = lineItems.filter(item => {
    const draft = lineItemValues[item.id];
    if (!draft) return false;
    const original = lineItemDraft(item);
    return (Object.keys(original) as Array<keyof LineItemDraft>).some(key => draft[key] !== original[key]);
  });
  const dirtyCount = dirtyFields.length + dirtyLineItems.length;

  const highConfidenceTargets = useMemo(
    () => fields.filter(field => !(reviewedOverrides[field.id] ?? field.reviewed) && field.confidence !== null && field.confidence >= 0.9),
    [fields, reviewedOverrides],
  );

  const invoiceWarnings = useMemo(() => documents
    .filter(document => document.documentType === "commercial_invoice")
    .flatMap(document => {
      const documentFields = fields.filter(field => field.fileId === document.id);
      const fieldValue = (key: string) => {
        const field = documentFields.find(item => item.fieldKey === key);
        return field ? values[field.id] ?? "" : "";
      };
      const lineAmounts = lineItems
        .filter(item => item.fileId === document.id)
        .map(item => lineItemValues[item.id]?.amount ?? item.amount);
      return validateInvoiceArithmetic({
        lineAmounts,
        subtotal: fieldValue("subtotal"),
        tax: fieldValue("tax"),
        total: fieldValue("total"),
      }).map(warning => `${document.filename}: ${warning}`);
    }), [documents, fields, values, lineItems, lineItemValues]);

  async function patchReview(payload: Record<string, unknown>, successMessage: string, reviewedIds: string[] = []) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/documents/${jobId}/review`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (response.ok) {
        if (reviewedIds.length) {
          setReviewedOverrides(current => ({ ...current, ...Object.fromEntries(reviewedIds.map(id => [id, true])) }));
        }
        setMessage(successMessage);
        router.refresh();
      } else {
        setMessage(data.error || "Could not save changes.");
      }
    } catch {
      setMessage("Network error while saving changes.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!dirtyFields.length && !dirtyLineItems.length) {
      setMessage("No changes to save.");
      return;
    }
    const updates = dirtyFields.map(f => ({ id: f.id, value: values[f.id] ?? "" }));
    const lineItemUpdates = dirtyLineItems.map(item => {
      const draft = lineItemValues[item.id];
      return { id: item.id, ...draft };
    });
    await patchReview(
      { updates, lineItemUpdates },
      `Saved ${dirtyFields.length} field change${dirtyFields.length === 1 ? "" : "s"} and ${dirtyLineItems.length} line item change${dirtyLineItems.length === 1 ? "" : "s"}.`,
      updates.map(update => update.id),
    );
  }

  async function confirmField(field: ReviewField) {
    if (isReviewed(field) || busy) return;
    const value = values[field.id] ?? "";
    const changed = value !== field.value;
    await patchReview(
      { updates: [{ id: field.id, ...(changed ? { value } : {}), reviewed: true }] },
      `Confirmed ${fieldLabel(field.fieldKey)}.`,
      [field.id],
    );
  }

  async function confirmHighConfidence() {
    if (!highConfidenceTargets.length || busy) return;
    await patchReview(
      { updates: highConfidenceTargets.map(field => ({ id: field.id, reviewed: true })) },
      `Confirmed ${highConfidenceTargets.length} high-confidence field${highConfidenceTargets.length === 1 ? "" : "s"}.`,
      highConfidenceTargets.map(field => field.id),
    );
  }

  const keyboardRef = useRef({ visibleFields, activeField, save, confirmField, selectField });
  keyboardRef.current = { visibleFields, activeField, save, confirmField, selectField };
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const isTyping = Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable || target.tagName === "BUTTON" || target.tagName === "A"));
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        void keyboardRef.current.save();
        return;
      }
      if (isTyping || event.metaKey || event.ctrlKey || event.altKey) return;
      const { visibleFields: visible, activeField: current, confirmField: confirm, selectField: select } = keyboardRef.current;
      if (!visible.length) return;
      const index = current ? visible.findIndex(field => field.id === current.id) : -1;
      if (event.key === "ArrowDown" || event.key.toLowerCase() === "j") {
        event.preventDefault();
        select(visible[Math.min(visible.length - 1, index + 1)]);
      } else if (event.key === "ArrowUp" || event.key.toLowerCase() === "k") {
        event.preventDefault();
        select(visible[Math.max(0, index < 0 ? 0 : index - 1)]);
      } else if (event.key === "Enter" && current) {
        event.preventDefault();
        void confirm(current);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!fields.length) {
    return <p className="muted">No field suggestions yet. Extract selectable PDF text first, then use “Suggest fields” above.{ocrEnabled ? " For scanned pages, run OCR first." : " Scanned PDFs require OCR, which is not configured."}</p>;
  }

  const documentPageCount = activeDocument?.pageCount || 1;
  const safePage = Math.min(Math.max(1, activePage), documentPageCount);
  const documentDuplicateWarnings = Object.entries(duplicateWarnings).filter(([fileId]) => documentFilter === "all" || fileId === documentFilter);
  const evidenceItem = activeLineItem;
  const evidenceText = evidenceItem ? evidenceItem.evidence : activeField?.evidence;
  const evidencePage = evidenceItem ? evidenceItem.sourcePage : activeField?.sourcePage;
  const evidenceTitle = evidenceItem
    ? `Line ${evidenceItem.lineIndex}${evidenceItem.description ? ` · ${evidenceItem.description}` : ""}`
    : activeField ? fieldLabel(activeField.fieldKey) : "";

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
            setActiveLineItemId(null);
            setActivePage(firstField?.sourcePage ?? lineItems.find(item => item.fileId === docId)?.sourcePage ?? 1);
          }}>
            {documents.map(document => <option key={document.id} value={document.id}>{document.filename}</option>)}
          </select>}
        </div>
        <div className="source-toolbar">
          <button className="secondary button-outline small-button" type="button" disabled={safePage <= 1} onClick={() => setActivePage(page => Math.max(1, page - 1))}>← Prev</button>
          <span className="muted">Page {safePage} of {documentPageCount}</span>
          <button className="secondary button-outline small-button" type="button" disabled={safePage >= documentPageCount} onClick={() => setActivePage(page => Math.min(documentPageCount, page + 1))}>Next →</button>
          {activeDocument?.pdfUrl && <a className="secondary button-outline small-button" href={activeDocument.pdfUrl} target="_blank" rel="noreferrer">Open PDF ↗</a>}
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
          {evidencePage || evidenceItem || activeField ? <span className="badge">{evidencePage ? `Page ${evidencePage}` : "No page"}</span> : null}
        </div>
        {evidenceTitle ? <>
          <div className="evidence-field-name">{evidenceTitle}</div>
          {evidenceText
            ? <blockquote className="evidence-quote"><mark>{evidenceText}</mark></blockquote>
            : <p className="muted">No evidence text was returned. Please compare the value with the source document.</p>}
        </> : <p className="muted">Click any field or line item to jump to its source page and highlight its evidence.</p>}
      </div>
    </aside>

    <div className="review-editor">
      {documentDuplicateWarnings.length > 0 && <div className="validation-alert duplicate-alert" role="alert">
        <strong>Possible duplicate invoice detected</strong>
        <ul>
          {documentDuplicateWarnings.map(([fileId, warning]) => <li key={fileId}>{warning}</li>)}
        </ul>
        <p className="muted">Review carefully before exporting or paying this invoice.</p>
      </div>}
      {invoiceWarnings.length > 0 && <div className="validation-alert" role="status">
        <strong>Amount check warning</strong>
        <ul>
          {invoiceWarnings.map(warning => <li key={warning}>{warning}</li>)}
        </ul>
        <p className="muted">These are advisory checks from the values currently shown. Extracted values are never changed automatically.</p>
      </div>}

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
          <button
            className="secondary button-outline small-button"
            type="button"
            disabled={busy || highConfidenceTargets.length === 0}
            onClick={() => void confirmHighConfidence()}
          >
            Confirm high-confidence ({highConfidenceTargets.length})
          </button>
        </div>
      </div>

      {visibleLineItems.length > 0 && <details className="line-items-panel" open>
        <summary>Invoice line items ({visibleLineItems.length})</summary>
        <div className="line-items-scroll">
          <table className="line-items-table">
            <thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Tax</th><th>Amount</th><th>Page</th><th>Conf.</th></tr></thead>
            <tbody>
              {visibleLineItems.map(item => {
                const draft = lineItemValues[item.id] ?? lineItemDraft(item);
                const active = activeLineItem?.id === item.id;
                const updateDraft = (key: keyof LineItemDraft, value: string) => setLineItemValues(current => ({ ...current, [item.id]: { ...draft, [key]: value } }));
                return <tr key={item.id} className={active ? "line-item-active" : ""} onClick={() => selectLineItem(item)}>
                  <td><input className="input line-input line-input-desc" value={draft.description} aria-label="Line item description" onFocus={() => selectLineItem(item)} onChange={event => updateDraft("description", event.target.value)} /></td>
                  <td><input className="input line-input" value={draft.quantity} aria-label="Line item quantity" onFocus={() => selectLineItem(item)} onChange={event => updateDraft("quantity", event.target.value)} /></td>
                  <td><input className="input line-input" value={draft.unitPrice} aria-label="Line item unit price" onFocus={() => selectLineItem(item)} onChange={event => updateDraft("unitPrice", event.target.value)} /></td>
                  <td><input className="input line-input line-input-sm" value={draft.taxRate} aria-label="Line item tax rate" onFocus={() => selectLineItem(item)} onChange={event => updateDraft("taxRate", event.target.value)} /></td>
                  <td><input className="input line-input" value={draft.amount} aria-label="Line item amount" onFocus={() => selectLineItem(item)} onChange={event => updateDraft("amount", event.target.value)} /></td>
                  <td className="line-item-meta">{item.sourcePage ? <button className="link-button" type="button" onClick={() => selectLineItem(item)}>P.{item.sourcePage}</button> : "—"}</td>
                  <td className="line-item-meta">{item.confidence === null ? "—" : `${Math.round(item.confidence * 100)}%`}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <p className="muted line-items-hint">Line items are editable. Changes are saved with “Save corrections” and exported on the Line Items sheet.</p>
      </details>}

      {visibleFields.length ? <div className="review-list">{visibleFields.map(field => {
        const value = values[field.id] ?? "";
        const empty = !value.trim();
        const lowConfidence = field.confidence !== null && field.confidence < 0.8;
        const active = field.id === activeField?.id;
        const reviewed = isReviewed(field);
        return <div
          className={`review-field${active ? " review-field-active" : ""}${reviewed ? " review-field-reviewed" : ""}`}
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
              {reviewed ? <span className="badge badge-success">Reviewed</span> : <span className="badge badge-warn">Needs review</span>}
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
              onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); void confirmField(field); } }}
              onChange={event => setValues(current => ({ ...current, [field.id]: event.target.value }))}
              aria-label={fieldLabel(field.fieldKey)}
            />
            {!reviewed && <button className="secondary button-outline small-button" type="button" disabled={busy} onClick={event => { event.stopPropagation(); void confirmField(field); }}>Confirm</button>}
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
          <span className="muted">Showing {visibleFields.length} of {fields.length} fields · {counts.needs_review} need review · ↑/↓ or J/K move · Enter confirm · Ctrl/⌘+Enter save</span>
        </div>
        <button className="button" type="button" disabled={busy || dirtyCount === 0} onClick={() => void save()}>{busy ? "Saving…" : "Save corrections"}</button>
      </div>
      {message && <p className="notice" role="status">{message}</p>}
    </div>
  </div>;
}
