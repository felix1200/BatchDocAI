# AI/OCR provider integration gate

BatchDoc AI now includes a concrete OpenAI-compatible Chat Completions adapter, but it remains disabled by default.

## Supported first AI release

- Input: selectable text already extracted from a PDF.
- Supported document types: commercial invoice, purchase order, business contract.
- Output: typed JSON fields with source page, verbatim evidence, confidence, and review flag.
- Validation: strict Zod schema, document-type allowlist, allowed field-key allowlist, source-page existence, and evidence substring verification.
- Every AI suggestion is forcibly marked for human review.
- Prompt-injection defense: PDF text is treated as untrusted source material, never as instructions.
- Scanned-image OCR: not included in this adapter.

## Configuration

Set these server-side environment variables only:

- `DOCUMENT_AI_ENABLED=false` until pricing, privacy, and billing gates are complete.
- `DOCUMENT_AI_BASE_URL`: HTTPS base URL for an OpenAI-compatible Chat Completions endpoint (without `/chat/completions`).
- `DOCUMENT_AI_MODEL`: exact model identifier supported by that endpoint.
- `DOCUMENT_AI_API_KEY`: provider API key.

The endpoint must support `response_format: { type: "json_object" }`. Use an HTTPS endpoint in production. Never put the API key in a `NEXT_PUBLIC_*` variable or commit it.

## Before enabling for customers

1. Confirm provider retention, training, and data-processing terms.
2. Confirm current model pricing and calculate cost by page/document type.
3. Benchmark representative native PDFs and poor-quality text extraction.
4. Add paid quote, atomic credit reservation, per-page worker queue, retries, and settlement.
5. Add customer disclosure and a retention/deletion policy.
6. Keep scanned-page OCR disabled until a separate OCR provider and page-rendering path are tested.

## Current state

- Adapter implemented and schema-validated; no live provider has been configured or called.
- No paid AI endpoint is exposed to customers yet.
- Existing regex suggestions remain free and separate.
- OCR and durable background processing remain disabled.
