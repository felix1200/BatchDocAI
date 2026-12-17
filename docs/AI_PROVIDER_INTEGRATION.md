# AI and OCR processing configuration

BatchDoc AI has a provider adapter for AI field extraction and a separate Mistral OCR adapter for scanned PDFs. Both are disabled until server-side credentials and explicit enable flags are configured.

## AI field extraction

Configure these server-only variables:

- \`DOCUMENT_AI_ENABLED=true\`
- \`DOCUMENT_AI_BASE_URL\`: HTTPS base URL for an OpenAI-compatible Chat Completions API, without \`/chat/completions\`
- \`DOCUMENT_AI_MODEL\`: exact model ID supported by the endpoint
- \`DOCUMENT_AI_API_KEY\`: provider API key

The model endpoint must support JSON mode. The adapter applies document-type field allowlists, strict schema validation, source-page verification, and verbatim evidence checks. Missing supported fields are returned as null. Every field is marked for human review. The provider receives extracted page text, not a public file URL.

## Scanned-document OCR

Configure these server-only variables:

- \`DOCUMENT_OCR_ENABLED=true\`
- \`DOCUMENT_OCR_API_KEY\`: Mistral API key
- \`DOCUMENT_OCR_BASE_URL=https://api.mistral.ai/v1/ocr\`
- \`DOCUMENT_OCR_MODEL=mistral-ocr-latest\`

OCR runs only on pages without selectable text. PDFs are split into resumable chunks of up to 10 pages, with a three-attempt page retry limit. The OCR service receives the PDF chunk as a Base64 data URI. OCR output is stored in the private database and is treated as untrusted source text.

Official API reference: [Mistral OCR API](https://docs.mistral.ai/api/endpoint/ocr).

## Processing and billing lifecycle

- Users must be authenticated and own the batch and file.
- All pages must contain non-empty text before AI credits are reserved.
- One credit is reserved per page; only successfully completed AI pages are charged.
- Failed or unprocessed page credits are returned by the settlement RPC.
- Files are processed one per bounded serverless request; users can safely continue large batches.
- A file lease recovers interrupted requests; AI attempts are limited to three.
- User-corrected values are never overwritten by AI.
- OCR and text extraction do not consume BatchDoc credits; third-party provider usage may still be billed to the merchant.

## Production controls

Before enabling these flags, verify provider retention, model-training, data-processing, and regional terms; set a per-page unit cost and package margin; test representative PDFs; and publish the business contact, privacy, terms, and refund details. Never expose provider keys in browser variables.
