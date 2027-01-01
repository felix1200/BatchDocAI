export type SummaryField = {
  field_key: string;
  field_value: unknown;
  user_corrected?: boolean | null;
  corrected_value?: unknown;
  review_required?: boolean | null;
};

export type SummaryFile = {
  original_filename: string;
  document_type: string | null;
  document_extractions?: SummaryField[] | null;
};

export const SUMMARY_COLUMNS = [
  "filename",
  "document_type",
  "invoice_number",
  "invoice_date",
  "due_date",
  "vendor_name",
  "purchase_order_number",
  "order_date",
  "delivery_date",
  "party_a",
  "party_b",
  "effective_date",
  "end_date",
  "payment_terms",
  "subtotal",
  "tax",
  "total",
  "currency",
  "corrected_fields",
  "fields_needing_review",
] as const;

function displayValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value);
}

export const FIELD_LABELS: Record<string, string> = {
  invoice_number: "Invoice Number",
  invoice_date: "Invoice Date",
  due_date: "Due Date",
  vendor_name: "Vendor Name",
  purchase_order_number: "Purchase Order Number",
  order_date: "Order Date",
  delivery_date: "Delivery Date",
  party_a: "Party A",
  party_b: "Party B",
  effective_date: "Effective Date",
  end_date: "End Date",
  payment_terms: "Payment Terms",
  subtotal: "Subtotal",
  tax: "Tax",
  total: "Total",
  currency: "Currency",
};

const FIELD_ORDER = [
  "invoice_number",
  "invoice_date",
  "due_date",
  "vendor_name",
  "purchase_order_number",
  "order_date",
  "delivery_date",
  "party_a",
  "party_b",
  "effective_date",
  "end_date",
  "payment_terms",
  "subtotal",
  "tax",
  "total",
  "currency",
];

export function fieldLabel(fieldKey: string) {
  if (FIELD_LABELS[fieldKey]) return FIELD_LABELS[fieldKey];
  return fieldKey
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, character => character.toUpperCase());
}

/**
 * Creates the default label/value spreadsheet: one row per document and one
 * column per extracted field label, so each label sits directly above its value.
 */
export function createLabelValueExport(files: SummaryFile[]) {
  const presentKeys = new Set<string>();
  for (const file of files) {
    for (const field of file.document_extractions ?? []) presentKeys.add(field.field_key);
  }
  const orderedKeys = [
    ...FIELD_ORDER.filter(key => presentKeys.has(key)),
    ...[...presentKeys].filter(key => !FIELD_ORDER.includes(key)).sort(),
  ];
  const headers = ["File Name", "Document Type", ...orderedKeys.map(fieldLabel)];
  const rows = files.map(file => {
    const values = new Map<string, string>();
    for (const field of file.document_extractions ?? []) {
      const value = field.user_corrected && field.corrected_value !== null && field.corrected_value !== undefined
        ? field.corrected_value
        : field.field_value;
      values.set(field.field_key, displayValue(value));
    }
    return [
      file.original_filename,
      file.document_type ?? "unknown",
      ...orderedKeys.map(key => values.get(key) ?? ""),
    ];
  });
  return { headers, rows, fieldKeys: orderedKeys };
}

export function createSummaryRows(files: SummaryFile[]) {
  return files.map(file => {
    const fields = file.document_extractions ?? [];
    const values = new Map<string, string>();
    let corrected = 0;
    let needsReview = 0;

    for (const field of fields) {
      const value = field.user_corrected && field.corrected_value !== null && field.corrected_value !== undefined
        ? field.corrected_value
        : field.field_value;
      if (value !== null && value !== undefined && displayValue(value) !== "") {
        values.set(field.field_key, displayValue(value));
      }
      if (field.user_corrected) corrected++;
      else if (field.review_required) needsReview++;
    }

    return {
      filename: file.original_filename,
      document_type: file.document_type ?? "unknown",
      invoice_number: values.get("invoice_number") ?? "",
      invoice_date: values.get("invoice_date") ?? "",
      due_date: values.get("due_date") ?? "",
      purchase_order_number: values.get("purchase_order_number") ?? "",
      order_date: values.get("order_date") ?? "",
      delivery_date: values.get("delivery_date") ?? "",
      party_a: values.get("party_a") ?? "",
      party_b: values.get("party_b") ?? "",
      effective_date: values.get("effective_date") ?? "",
      end_date: values.get("end_date") ?? "",
      payment_terms: values.get("payment_terms") ?? "",
      subtotal: values.get("subtotal") ?? "",
      tax: values.get("tax") ?? "",
      total: values.get("total") ?? "",
      currency: values.get("currency") ?? "",
      corrected_fields: corrected,
      fields_needing_review: needsReview,
    };
  });
}
