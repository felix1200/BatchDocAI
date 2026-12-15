export const MAX_FILES_PER_BATCH = 20;
export const MAX_FILE_BYTES = 30 * 1024 * 1024;
export const MAX_PAGES_PER_FILE = 100;
export const MAX_PAGES_PER_BATCH = 500;

export const DOCUMENT_TYPES = ["commercial_invoice", "business_contract", "purchase_order", "unknown"] as const;
export type DocumentType = typeof DOCUMENT_TYPES[number];

export function detectDocumentType(name: string): DocumentType {
  const value = name.toLowerCase();
  if (value.includes("invoice")) return "commercial_invoice";
  if (value.includes("contract") || value.includes("agreement")) return "business_contract";
  if (value.includes("purchase") || value.includes("po-")) return "purchase_order";
  return "unknown";
}
