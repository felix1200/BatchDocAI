# Supabase project notes

The BatchDoc AI Supabase project is provisioned independently from all other products.

- Project ref: `pygtnjgatzowvcbziihz`
- Region: `us-west-1`
- Project URL: `https://pygtnjgatzowvcbziihz.supabase.co`
- Private Storage bucket: `private-documents` (PDF-only, 30 MB object limit)

## Live migration history

The following migrations are already applied to the live project:

- `20261214090908_initial_document_platform`
- `20261214100457_harden_user_write_policies`
- `20261214100539_restrict_payment_event_access`
- `20261215010913_atomic_credit_reservation_and_settlement`
- `20261215011028_atomic_credit_reservation_and_settlement`
- `20261215011056_validate_upload_batch_before_credit_reservation`
- `20261215011345_restrict_credit_reservation_to_server`

The live schema includes profiles, credit accounts and ledger, payment orders/events, document jobs/files/pages/extractions, and processing events. RLS is enabled on all application tables.

## Reconstructed bootstrap snapshot

`schema.sql` is a reconstructed, consolidated bootstrap snapshot of the live schema, policies, auth trigger, credit RPCs, and private Storage bucket/policies.

**Important:** this file is intended only for provisioning a fresh Supabase project. It is not an incremental migration and must not be run against the existing live project. It has been reconstructed from catalog metadata and function definitions, but has not yet been validated by applying it to a disposable fresh Supabase project. Treat it as a reviewed starting point, not as a verified one-click migration.

The historical migration filenames above are retained as a record of what was applied to the live project. Their original individual SQL files were not recovered.

## Security invariants

- User-facing tables remain protected by RLS and owner-scoped policies.
- `payment_events` deliberately has RLS enabled and no client policies; webhook payloads are server-only.
- Private object paths begin with the authenticated user's UUID.
- Browser code uses only the publishable key.
- Reservation and settlement RPCs are executable only by `service_role`.
- New accounts start with zero credits.
- Do not use any Rainbow Breath / OurStory AI credentials, storage buckets, payment products, or balances.
