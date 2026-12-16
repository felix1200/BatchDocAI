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
