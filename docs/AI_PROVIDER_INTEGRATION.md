# AI/OCR provider integration gate

The repository contains a provider interface and strict output validator. It intentionally does not call an external model.

## Before enabling a provider

1. Confirm the provider supports the required PDF/image or page-image input path.
2. Obtain current official pricing for input, output, image/PDF processing, OCR, and any minimum charges.
3. Benchmark representative commercial invoices, contracts, and purchase orders:
   - native/text PDFs
   - scanned PDFs
   - multi-page files
   - low-quality and rotated pages
   - conflicting or missing fields
4. Record actual cost per page by document type and scan status. Include retries and failed requests.
5. Set a conservative credit cost that covers provider cost, storage/compute, payment fees, refunds, and margin.
6. Approve the provider, API key storage, data-processing terms, retention policy, and customer disclosure before any real customer file is sent.

## Required provider contract

Implement `ExtractionProvider` in `lib/extraction/provider.ts`. Provider output must pass `ExtractionResultSchema` before it can be written to the database.

Each non-null field requires:
- a page number
- a verbatim evidence excerpt
- confidence from 0 to 1, or null
- an explicit review flag

Missing values must be null and flagged for review. Duplicate field keys and non-null values without evidence are rejected.

## Required processing sequence

1. Server retrieves the uploaded object from the private bucket.
2. Server independently validates PDF signature, size, page count, encryption/readability, and actual page count.
3. Actual page count is compared with the upload estimate. No credits are reserved if it differs or validation fails.
4. Server calculates a quote using the approved rate card and shows the quote before processing.
5. Only after user confirmation does the server reserve credits atomically.
6. Worker processes pages with bounded concurrency, per-page retries, and idempotency keys.
7. Validate provider output, persist page results and field evidence.
8. Settle credits only for successfully processed pages; refund unused reservation on partial or total failure.
9. Record provider/model/version, token usage, processing duration, and cost metadata without storing secrets.

## Current state

- Provider: disabled.
- External API calls: none.
- Credits: no upload-time deduction; no processing reservation is active.
- Do not enable a provider by adding an API key alone. A worker, verified PDF parser, pricing configuration, customer disclosure, and operational tests are also required.
