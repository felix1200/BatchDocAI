# OCR integration

BatchDoc AI supports scanned and image-only PDF pages through Alibaba Cloud Model Studio Qwen3.5-OCR using the OpenAI-compatible Chat Completions API with image input.

## Server-only configuration

- `DOCUMENT_OCR_ENABLED=true`
- `DOCUMENT_OCR_API_KEY`: Alibaba Cloud Model Studio API key for the same region/workspace as the endpoint
- `DOCUMENT_OCR_BASE_URL`: workspace OpenAI-compatible base URL, for example `https://{WorkspaceId}.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1` (a full URL ending in `/chat/completions` is also accepted)
- `DOCUMENT_OCR_MODEL=qwen3.5-ocr` (defaults to `qwen3.5-ocr` when omitted)

The application appends `/chat/completions` when it is not already present and requires an HTTPS endpoint. Never expose the API key or signed document URLs to browser code.

## Page handling and privacy

The application first extracts selectable PDF text for free and sends only pages that do not already contain text to OCR.

For each OCR request the server:

1. Downloads the original PDF from the private Supabase Storage bucket.
2. Renders the missing page to a PNG image with PDF.js and `@napi-rs/canvas` on a white background (scale capped at 2.5x, longest side capped at 2400 px). The PNG must be no larger than 20 MB.
3. Uploads the temporary PNG to the same private bucket under `ocr-tmp/{userId}/{jobId}/{fileId}/{uuid}.png`.
4. Creates a read-only signed URL with a five-minute expiry and sends it as the `image_url` content part of a Chat Completions request (`min_pixels: 3072`, `max_pixels: 8388608`).
5. Saves the recognized text against the corresponding original page (`text_source = 'ocr'`) and removes the temporary PNG in a `finally` cleanup.

The signed URL is never returned to the browser. A file-level lease (`ocr_processing_started_at`) prevents concurrent OCR requests for the same PDF, and OCR/cancellation/deletion/AI reservation are serialized through the parent job row. Each page has a three-attempt retry limit; only a real provider attempt increments the counter, while local rendering/upload failures do not consume retries.

The response parser prefers Qwen's post-processed OCR text (`message.ocr_result.processed_text` or `message.processed_text`) and then falls back to string or multimodal `message.content` text. Provider HTTP errors are surfaced as sanitized error codes without exposing response bodies.

OCR text is untrusted document content. It is passed through the same field allowlists, evidence checks, and mandatory human-review rules as selectable PDF text.

## Operational limits

- PDF size: at most 30 MB per original file.
- Pages: at most 100 per file and 500 per batch.
- OCR request: one missing page at a time; the dashboard resumes across requests and can be run again to continue.
- OCR does not deduct BatchDoc credits or the free AI page allowance. AI field extraction is the allowance/billable stage.
- If OCR returns no text after retries, the page must be manually reviewed or re-uploaded.
- The OCR provider receives a signed image URL and processes the rendered page image outside BatchDoc AI. Confirm provider retention, data processing, and regional requirements before enabling this for customer documents.

## Provider reference

See Alibaba Cloud's [Qwen OCR guide](https://www.alibabacloud.com/help/en/model-studio/qwen-vl-ocr) and [OpenAI-compatible API documentation](https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-responses).
