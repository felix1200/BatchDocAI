import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type Rule = { key: string; labels: RegExp; capture?: number };
const invoiceRules: Rule[] = [
  { key: "invoice_number", labels: /\b(?:(?:invoice|inv)\s*(?:number|no\.?|#)|purchase\s*order\s*(?:number|no\.?|#)|po\s*(?:number|no\.?|#)|order\s*(?:number|no\.?|#))\s*[:#-]?\s*(.{1,80})/i },
  { key: "invoice_date", labels: /\b(?:invoice\s*date|date\s*issued|issued\s*on|order\s*date|date\s*ordered)\s*[:#-]?\s*(.{1,50})/i },
  { key: "due_date", labels: /\b(?:due\s*date|payment\s*due|due\s*by)\s*[:#-]?\s*(.{1,50})/i },
  { key: "subtotal", labels: /\b(?:sub\s*total|subtotal)\s*[:#-]?\s*((?:USD|EUR|GBP|CAD|AUD|[$€£])\s*)?(-?\d[\d,]*(?:\.\d{1,4})?)/i, capture: 2 },
  { key: "tax", labels: /\b(?:tax|vat|sales\s*tax)\s*[:#-]?\s*((?:USD|EUR|GBP|CAD|AUD|[$€£])\s*)?(-?\d[\d,]*(?:\.\d{1,4})?)/i, capture: 2 },
  { key: "total", labels: /\b(?:grand\s*total|invoice\s*total|total\s*due|amount\s*due|total)\s*[:#-]?\s*((?:USD|EUR|GBP|CAD|AUD|[$€£])\s*)?(-?\d[\d,]*(?:\.\d{1,4})?)/i, capture: 2 },
  { key: "currency", labels: /\b(?:currency)\s*[:#-]?\s*(USD|EUR|GBP|CAD|AUD)\b/i, capture: 1 },
];
const purchaseOrderRules: Rule[] = [
  { key: "purchase_order_number", labels: /\b(?:purchase\s*order\s*(?:number|no\.?|#)|po\s*(?:number|no\.?|#)|order\s*(?:number|no\.?|#))\s*[:#-]?\s*(.{1,80})/i },
  { key: "order_date", labels: /\b(?:purchase\s*order\s*date|order\s*date|date\s*ordered)\s*[:#-]?\s*(.{1,50})/i },
  { key: "delivery_date", labels: /\b(?:requested\s*delivery|delivery\s*date|deliver\s*by)\s*[:#-]?\s*(.{1,50})/i },
  ...invoiceRules.filter(rule => ["subtotal", "tax", "total", "currency"].includes(rule.key)),
];
const contractRules: Rule[] = [
  { key: "party_a", labels: /\b(?:first\s*party|party\s*a|client|customer)\s*[:#-]?\s*(.{2,100})/i },
  { key: "party_b", labels: /\b(?:second\s*party|party\s*b|provider|vendor|contractor)\s*[:#-]?\s*(.{2,100})/i },
  { key: "effective_date", labels: /\b(?:effective\s*date|commencement\s*date|starts?\s*on)\s*[:#-]?\s*(.{1,60})/i },
  { key: "end_date", labels: /\b(?:expiration\s*date|expiry\s*date|termination\s*date|ends?\s*on)\s*[:#-]?\s*(.{1,60})/i },
  { key: "payment_terms", labels: /\b(?:payment\s*terms|payment\s*schedule|fees?\s*and\s*payment)\s*[:#-]?\s*(.{2,300})/i },
];

function clean(value: string) {
  return value.replace(/\s+/g, " ").replace(/[|•]+$/g, "").trim().slice(0, 300);
}

function findCandidates(text: string, rule: Rule) {
  const found: Array<{ value: string; page: number; evidence: string }> = [];
  for (const block of text.split("\n")) {
    const line = block.trim();
    if (!line || line.length > 1000) continue;
    const between = rule.key === "party_a"
      ? line.match(/\bbetween\s+(.{2,100}?)\s+\band\b/i)
      : rule.key === "party_b"
        ? line.match(/\bbetween\s+.{2,100}?\s+\band\s+(.{2,100}?)(?=\s*(?:[,;.]|\(|$))/i)
        : null;
    const match = rule.labels.exec(line);
    if (!between && !match) continue;
    const raw = between ? between[1] : rule.capture ? match?.[rule.capture] : match?.[1];
    if (!raw) continue;
    const value = clean(raw).replace(/[;,|]+$/, "").trim();
    if (!value) continue;
    found.push({ value, page: 0, evidence: line.slice(0, 500) });
  }
  return found;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  let body: { jobId?: string; fileId?: string };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid extraction request." }, { status: 400 });
  }
  if (typeof body.jobId !== "string" || typeof body.fileId !== "string") {
    return NextResponse.json({ error: "A valid batch and file are required." }, { status: 400 });
  }

  const { data: file } = await supabase.from("document_files")
    .select("id,job_id,user_id,original_filename,page_count,document_type")
    .eq("id", body.fileId).eq("job_id", body.jobId).eq("user_id", user.id).maybeSingle();
  if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });

  const rules = file.document_type === "commercial_invoice"
    ? invoiceRules
    : file.document_type === "purchase_order"
      ? purchaseOrderRules
      : file.document_type === "business_contract" ? contractRules : null;
  if (!rules) return NextResponse.json({ error: "Choose Invoice, Purchase Order, or Contract as the document type before extracting fields." }, { status: 422 });

  const { data: pages, error: pagesError } = await supabase.from("document_pages")
    .select("page_number,status,extracted_text")
    .eq("file_id", file.id).order("page_number", { ascending: true });
  if (pagesError || !pages || pages.length !== file.page_count || pages.some(p => p.status !== "completed" || typeof p.extracted_text !== "string")) {
    return NextResponse.json({ error: "Extract selectable PDF text for every page first. Scanned PDFs need OCR, which is not enabled." }, { status: 409 });
  }

  const allText = pages.map(p => p.extracted_text || "").join("\n");
  if (allText.length > 1_500_000) return NextResponse.json({ error: "This document has too much extracted text for one rules pass." }, { status: 413 });

  const output = rules.map(rule => {
    const candidates = pages.flatMap(page => findCandidates(page.extracted_text || "", rule)
      .map(candidate => ({ ...candidate, page: page.page_number })));
    const unique = [...new Map(candidates.map(c => [c.value.toLowerCase(), c])).values()];
    if (unique.length === 1) return { rule, value: unique[0].value, page: unique[0].page, evidence: unique[0].evidence };
    return { rule, value: null as string | null, page: null as number | null, evidence: unique.length > 1 ? "Multiple different labeled values were found; manual review is required." : null };
  });

  let saved = 0;
  for (const item of output) {
    const { data: existing, error: readError } = await supabase.from("document_extractions")
      .select("id,user_corrected")
      .eq("file_id", file.id).eq("field_key", item.rule.key).maybeSingle();
    if (readError) return NextResponse.json({ error: "Could not read existing extracted fields." }, { status: 500 });
    if (existing?.user_corrected) continue;

    const values = {
      field_value: item.value,
      source_page: item.page,
      evidence: item.evidence,
      confidence: item.value === null ? null : 0.65,
      review_required: true,
    };
    const write = existing
      ? await supabase.from("document_extractions").update({ ...values, updated_at: new Date().toISOString() }).eq("id", existing.id)
      : await supabase.from("document_extractions").insert({ file_id: file.id, field_key: item.rule.key, ...values });
    if (write.error) return NextResponse.json({ error: "Could not save extracted fields. Please retry." }, { status: 500 });
    saved++;
  }

  return NextResponse.json({
    fileId: file.id,
    documentType: file.document_type,
    fieldsSaved: saved,
    fieldsFound: output.filter(item => item.value !== null).length,
    reviewRequired: true,
    message: "Rule-based suggestions are saved. Verify every value against its page evidence before use; no AI/OCR service was called.",
  });
}
