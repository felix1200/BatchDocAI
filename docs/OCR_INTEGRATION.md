# OCR integration

BatchDoc AI supports scanned and image-only PDF pages through the Mistral OCR REST API.

## Server-only configuration

- \`DOCUMENT_OCR_ENABLED=true\`
- \`DOCUMENT_OCR_API_KEY\`: Mistral API key
- \`DOCUMENT_OCR_BASE_URL=https://api.mistral.ai/v1/ocr\`
- \`DOCUMENT_OCR_MODEL=mistral-ocr-latest\`

The endpoint accepts a PDF as a Base64 data URI and returns page-level Markdown. The application sends only pages that do not already contain selectable text. It splits each file into resumable chunks of at most 10 pages, preserves the original page order, and saves OCR text into the private Supabase database. A file-level lease prevents concurrent OCR requests for the same PDF. Each page has a three-attempt retry limit.

OCR text is untrusted document content. It is passed through the same field allowlists, evidence checks, and mandatory human-review rules as selectable PDF text.

## Operational limits

- PDF size: at most 30 MB per file.
- Pages: at most 100 per file and 500 per batch.
- OCR request: at most 10 missing pages at a time.
- OCR does not deduct BatchDoc credits. AI field extraction is the billable stage.
- If OCR returns no text after retries, the page must be manually reviewed or re-uploaded.
- The OCR provider processes document bytes outside BatchDoc AI. Confirm provider retention, data processing, and regional requirements before enabling this for customer documents.

## Provider reference

Mistral's OCR endpoint accepts PDF data URIs and returns one Markdown result per page. See the official [OCR API documentation](https://docs.mistral.ai/api/endpoint/ocr) and [document processing guide](https://docs.mistral.ai/studio/document-processing/process-documents).
