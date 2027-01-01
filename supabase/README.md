# Supabase project notes

The BatchDoc AI Supabase project is provisioned independently from all other products.

- Project ref: `pygtnjgatzowvcbziihz`
- Region: `us-west-1`
- Project URL: `https://pygtnjgatzowvcbziihz.supabase.co`
- Private Storage bucket: `private-documents` (PDF-only, 30 MB object limit)

## Migrations

The repository's `supabase/migrations/` directory contains the incremental changes applied after the 2026-12-15 snapshot (OCR/AI processing state, Waffo amount validation and refunds, reconciliation issues, scanned-PDF OCR, free AI page allowance, upload/deletion/finalization locks, username/password auth). Earlier 2026-12-14/15 migrations (`initial_document_platform`, `harden_user_write_policies`, `restrict_payment_event_access`, atomic credit reservation/settlement, upload validation, service-role restrictions) were reconstructed into `schema.sql`; their original individual SQL files are not in the repository.

`20270101000000_restore_reservation_guards_for_ten_free_pages.sql` must be applied after `20261222010000_increase_free_ai_pages_to_ten.sql`: the 10-page migration replaced `reserve_document_job_credits` with a version that dropped the deletion/finalization/OCR-lease guards, and this follow-up restores them while keeping the 10-page allowance and auto-provisioning a missing `credit_accounts` row.

`20270102000000_daily_free_ai_pages.sql` must be applied after that restoration migration: it keeps all guards and changes the free AI allowance to up to 10 successfully AI-processed pages per UTC day, resetting at 00:00 UTC. Existing ledger rows remain; only reservations created in the current UTC day count toward the daily limit.

`20270103000000_retry_failed_jobs.sql` adds `document_jobs.reservation_attempt`, the `reset_failed_document_job` RPC, and attempt-scoped reservation/refund keys so a failed batch can be retried from the workspace without re-uploading. Apply it after the daily-limit migration.

`20270104000000_line_items_review_and_duplicates.sql` adds `document_extractions.reviewed/reviewed_at`, `document_files.file_hash`, and the `document_line_items` table with RLS. Apply it after the retry migration before using line-item extraction, reviewed state, or duplicate-file protection.

The live schema includes profiles, credit accounts and ledger, payment orders/events, document jobs/files/pages/extractions, processing events, and payment reconciliation issues. RLS is enabled on all application tables.

## Reconstructed bootstrap snapshot

`schema.sql` is a consolidated snapshot reconstructed from the live catalog on 2026-12-15, with some later function definitions appended. It is not a complete substitute for the migrations directory: it is missing later changes such as the `profiles.username` column/trigger and the free-page allowance columns and RPC version.

**Important:** this file is intended only for provisioning a fresh Supabase project. It is not an incremental migration and must not be run against the existing live project. It has not been validated by applying it to a disposable fresh Supabase project. For a fresh project, treat `schema.sql` as a starting point and then apply `supabase/migrations/*.sql` in filename order (or regenerate a verified snapshot from the live catalog); verify the result before relying on it.

## Security invariants

- User-facing tables remain protected by RLS and owner-scoped policies.
- `payment_events` deliberately has RLS enabled and no client policies; webhook payloads are server-only.
- Private object paths begin with the authenticated user's UUID.
- Browser code uses only the publishable key.
- Reservation and settlement RPCs are executable only by `service_role`.
- New accounts start with zero credits.
- Do not use any Rainbow Breath / OurStory AI credentials, storage buckets, payment products, or balances.
