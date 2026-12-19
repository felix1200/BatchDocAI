# OCR integration

BatchDoc AI supports scanned and image-only PDF pages through Alibaba Cloud Model Studio Qwen3.5-OCR.

## Server-only configuration

- `DOCUMENT_OCR_ENABLED=true`
- `DOCUMENT_OCR_API_KEY`: Alibaba Cloud Model Studio API key for the same region/workspace as the endpoint
- `DOCUMENT_OCR_BASE_URL`: Singapore Workspace base URL, for example `https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1`
- `DOCUMENT_OCR_MODEL=qwen3.5-ocr`

The application calls the Responses API at `/responses` and uses the `document_parsing` OCR task. Configure the real Workspace ID in the Vercel server-side environment; never expose the API key or signed document URLs to browser code.

## Page handling and privacy

The application first extracts selectable PDF text for free and sends only pages that do not already contain text to OCR. Qwen's PDF Responses API returns a document-level custom OCR result; its documented response does not guarantee a page-indexed result array. To preserve exact source-page mapping, BatchDoc AI therefore creates a one-page PDF for each OCR request and stores that result only against the corresponding original page.

The original PDF remains in the private Supabase Storage bucket. For each request, the server uploads the one-page temporary PDF to the same private bucket, creates a read-only signed URL with a five-minute expiry, sends that URL to Qwen, and removes the temporary object in a `finally` cleanup. The signed URL is never returned to the browser. A file-level lease prevents concurrent OCR requests for the same PDF. Each page has a three-attempt retry limit.

OCR text is untrusted document content. It is passed through the same field allowlists, evidence checks, and mandatory human-review rules as selectable PDF text.

## Operational limits

- PDF size: at most 30 MB per original file.
- Pages: at most 100 per file and 500 per batch.
- OCR request: one missing page at a time; the dashboard resumes across requests and can be run again to continue.
- Qwen PDF input limit: 100 MB; `document_parsing` supports up to 50 pages per PDF. BatchDoc AI sends one page per request to guarantee page mapping.
- OCR does not deduct BatchDoc credits. AI field extraction is the billable stage.
- If OCR returns no text after retries, the page must be manually reviewed or re-uploaded.
- The OCR provider processes document bytes outside BatchDoc AI. Confirm provider retention, data processing, and regional requirements before enabling this for customer documents.

## Provider reference

See Alibaba Cloud's [Qwen OCR guide](https://www.alibabacloud.com/help/en/model-studio/qwen-vl-ocr) and [OpenAI-compatible Responses API documentation](https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-responses).
