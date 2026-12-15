import { z } from "zod";

export const ExtractedFieldSchema = z.object({
  key: z.string().min(1).max(120).regex(/^[a-z][a-z0-9_.-]*$/),
  value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  sourcePage: z.number().int().positive().nullable(),
  evidence: z.string().max(1200).nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  reviewRequired: z.boolean(),
}).strict();

export const ExtractionResultSchema = z.object({
  documentType: z.enum([
    "commercial_invoice",
    "business_contract",
    "purchase_order",
    "unknown",
  ]),
  fields: z.array(ExtractedFieldSchema).max(250),
  warnings: z.array(z.string().max(500)).max(50).default([]),
}).strict().superRefine((result, ctx) => {
  const seen = new Set<string>();
  for (const field of result.fields) {
    if (seen.has(field.key)) {
      ctx.addIssue({
        code: "custom",
        message: `Duplicate field key: ${field.key}`,
        path: ["fields"],
      });
    }
    seen.add(field.key);
    if (field.value === null && !field.reviewRequired) {
      ctx.addIssue({
        code: "custom",
        message: `Missing field "${field.key}" must be flagged for review.`,
        path: ["fields"],
      });
    }
    if (field.value !== null && (!field.evidence || field.sourcePage === null)) {
      ctx.addIssue({
        code: "custom",
        message: `Non-empty field "${field.key}" requires page-level evidence.`,
        path: ["fields"],
      });
    }
  }
});

export type ExtractionResult = z.infer<typeof ExtractionResultSchema>;
export type ExtractedField = z.infer<typeof ExtractedFieldSchema>;
