import type { DocumentType } from "@/lib/document-types";
import { ExtractionResultSchema, type ExtractionResult } from "./schema";

export type ExtractionPageInput = {
  pageNumber: number;
  text?: string;
  imageDataUrl?: string;
};

export type ExtractionInput = {
  fileName: string;
  documentType: DocumentType;
  pages: ExtractionPageInput[];
};

export interface ExtractionProvider {
  readonly id: string;
  extract(input: ExtractionInput): Promise<ExtractionResult>;
}

/**
 * Provider boundary only. No external model is called by this module.
 * A concrete provider must be explicitly configured and cost-approved first.
 */
export class DisabledExtractionProvider implements ExtractionProvider {
  readonly id = "disabled";

  async extract(): Promise<ExtractionResult> {
    throw new Error("EXTRACTION_PROVIDER_NOT_CONFIGURED");
  }
}

export function validateProviderOutput(value: unknown): ExtractionResult {
  return ExtractionResultSchema.parse(value);
}

export function getExtractionProvider(): ExtractionProvider {
  // Intentionally disabled until a provider, data-processing terms, and unit
  // economics are approved. Never infer a provider from unrelated API keys.
  return new DisabledExtractionProvider();
}
