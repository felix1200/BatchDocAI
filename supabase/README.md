# Supabase project notes

The BatchDoc AI Supabase project has already been provisioned independently from all other products.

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

The current live schema contains profiles, credit accounts and ledger, payment orders/events, document jobs/files/pages/extractions, and processing events. RLS is enabled on all application tables.

**Migration source caveat:** the live migration history is confirmed, but the original SQL source files were not recovered into this repository during the code reconstruction. Before creating a fresh second Supabase project from this repository, export/reconstruct and review the complete migration SQL. Do not assume this folder alone can provision a clean database yet.

## Security invariants

- User-facing tables must remain protected by RLS.
- Private object paths begin with the authenticated user's UUID.
- Browser code uses only the publishable key.
- Reservation and settlement RPCs are server-role-only.
- A user starts with zero credits.
- Do not use any Rainbow Breath / OurStory AI credentials, storage buckets, payment products, or balances.
