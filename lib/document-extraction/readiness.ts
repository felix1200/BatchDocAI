export type RuleReadinessPage = {
  status: string;
  extracted_text: string | null;
};

export type RuleReadinessInput = {
  document_type: string | null;
  page_count: number;
  document_pages: RuleReadinessPage[] | null | undefined;
};

const SUPPORTED_RULE_TYPES = new Set([
  "commercial_invoice",
  "business_contract",
  "purchase_order",
]);

export function getRuleExtractionReadiness(file: RuleReadinessInput) {
  const supported = SUPPORTED_RULE_TYPES.has(file.document_type || "");
  const pages = file.document_pages || [];
  const complete = Number.isInteger(file.page_count) &&
    file.page_count > 0 &&
    pages.length === file.page_count &&
    pages.every(page =>
      page.status === "completed" &&
      typeof page.extracted_text === "string" &&
      page.extracted_text.trim().length > 0
    );

  return {
    supported,
    complete,
    ready: supported && complete,
  };
}
