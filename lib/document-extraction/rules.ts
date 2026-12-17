export type Rule = { key: string; labels: RegExp; capture?: number };
export type ExtractedPage = { page_number: number; extracted_text: string | null };
export type RuleSuggestion = {
  rule: Rule;
  value: string | null;
  page: number | null;
  evidence: string | null;
};

const invoiceRules: Rule[] = [
  { key: "invoice_number", labels: /\b(?:(?:invoice|inv)\s*(?:number|no\.?|#))\s*[:#-]?\s*(.{1,80})/i },
  { key: "invoice_date", labels: /\b(?:invoice\s*date|date\s*issued|issued\s*on)\s*[:#-]?\s*(.{1,50})/i },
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
    const partyLabel = rule.key === "party_a"
      ? line.match(/\bparty\s*a\s*[:#\-–—]?\s*(.{2,100}?)(?=\s*(?:,?\s+and\s+party\s*b\b|,\s+(?:a|an)\s+|[;.]|$))/i)
      : rule.key === "party_b"
        ? line.match(/\bparty\s*b\s*[:#\-–—]?\s*(.{2,100}?)(?=\s*(?:,\s+(?:a|an)\s+|[;.]|$))/i)
        : null;
    const between = !partyLabel && rule.key === "party_a"
      ? line.match(/\bbetween\s+(.{2,100}?)\s+\band\b/i)
      : !partyLabel && rule.key === "party_b"
        ? line.match(/\bbetween\s+.{2,100}?\s+\band\s+(.{2,100}?)(?=\s*(?:[,;.]|\(|$))/i)
        : null;
    const match = rule.labels.exec(line);
    if (!partyLabel && !between && !match) continue;
    const raw = partyLabel ? partyLabel[1] : between ? between[1] : rule.capture ? match?.[rule.capture] : match?.[1];
    if (!raw) continue;
    const value = clean(raw).replace(/[;,|]+$/, "").trim();
    if (!value) continue;
    found.push({ value, page: 0, evidence: line.slice(0, 500) });
  }
  return found;
}

export function extractRuleSuggestions(documentType: string, pages: ExtractedPage[]): RuleSuggestion[] | null {
  const rules = documentType === "commercial_invoice"
    ? invoiceRules
    : documentType === "purchase_order"
      ? purchaseOrderRules
      : documentType === "business_contract" ? contractRules : null;
  if (!rules) return null;
  return rules.map(rule => {
    const candidates = pages.flatMap(page => findCandidates(page.extracted_text || "", rule)
      .map(candidate => ({ ...candidate, page: page.page_number })));
    const unique = [...new Map(candidates.map(candidate => [candidate.value.toLowerCase(), candidate])).values()];
    if (unique.length === 1) {
      return { rule, value: unique[0].value, page: unique[0].page, evidence: unique[0].evidence };
    }
    return {
      rule,
      value: null,
      page: null,
      evidence: unique.length > 1 ? "Multiple different labeled values were found; manual review is required." : null,
    };
  });
}
