# AI and OCR processing configuration

BatchDoc AI has a provider adapter for AI field extraction and a separate Qwen3.5-OCR adapter for scanned PDFs. Both are disabled until server-side credentials and explicit enable flags are configured.

## AI field extraction

Configure these server-only variables:

- `DOCUMENT_AI_ENABLED=true`
- `DOCUMENT_AI_BASE_URL`: HTTPS base URL for an OpenAI-compatible Chat Completions API, without `/chat/completions`
- `DOCUMENT_AI_MODEL`: exact model ID supported by the endpoint
- `DOCUMENT_AI_API_KEY`: provider API key

The model endpoint must support JSON mode. The adapter applies document-type field allowlists, strict schema validation, source-page verification, and verbatim evidence checks. Missing supported fields are returned as null. Every field is marked for human review. The provider receives extracted page text, not a public file URL.

## Scanned-document OCR

Configure these server-only variables:

- `DOCUMENT_OCR_ENABLED=true`
- `DOCUMENT_OCR_API_KEY`: Alibaba Cloud Model Studio API key for the workspace/region used by the endpoint
- `DOCUMENT_OCR_BASE_URL`: workspace OpenAI-compatible base URL, for example `https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1`
- `DOCUMENT_OCR_MODEL=qwen3.5-ocr`

The adapter calls the OpenAI-compatible Chat Completions endpoint with image input (`image_url`). OCR runs only on pages without selectable text. Each missing page is rendered to a temporary PNG in the private bucket and sent to the provider as a five-minute signed URL; one page is processed per request, with a three-attempt page retry limit. Temporary PNGs are deleted after each request. OCR output is stored in the private database and is treated as untrusted source text. See [OCR_INTEGRATION.md](OCR_INTEGRATION.md) for the full page-handling and privacy details.

## Processing and billing lifecycle

- Users must be authenticated and own the batch and file.
- All pages must contain non-empty text (selectable PDF text or OCR) before AI credits are reserved.
- Each account has a daily free allowance of up to 10 successfully AI-processed pages per UTC day, reset at 00:00 UTC. Once today's allowance is exhausted, paid credits are required only when paid launch is enabled.
- One page of daily free allowance or one paid credit is reserved per page; only successfully completed AI pages are charged.
- Failed or unprocessed page reservations are returned by the settlement RPC.
- Files are processed one per bounded serverless request; users can safely continue large batches.
- A file lease recovers interrupted requests; AI attempts are limited to three.
- User-corrected values are never overwritten by AI.
- OCR and text extraction do not consume BatchDoc credits or the free AI page allowance; third-party provider usage may still be billed to the merchant.

## Production controls

Before enabling these flags, verify provider retention, model-training, data-processing, and regional terms; set a per-page unit cost and package margin; test representative PDFs; and publish the business contact, privacy, terms, and refund details. Never expose provider keys in browser variables.
