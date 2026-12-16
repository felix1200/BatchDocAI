-- Permit re-running rule extraction to refresh machine suggestions.
-- The API skips rows already corrected by the user.
grant update (field_value, source_page, evidence, confidence, review_required, updated_at)
on table public.document_extractions to authenticated;
