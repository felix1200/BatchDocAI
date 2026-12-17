-- Allow authenticated users to save rule-based extraction suggestions
-- only for documents they own. User-corrected values remain protected by the
-- existing update policy and are never overwritten by the extraction route.

grant insert (file_id, field_key, field_value, source_page, evidence, confidence, review_required)
on table public.document_extractions to authenticated;

create policy document_extractions_insert_own
on public.document_extractions
for insert
to authenticated
with check (
  exists (
    select 1
    from public.document_files f
    where f.id = document_extractions.file_id
      and f.user_id = (select auth.uid())
  )
);

-- Permit re-running rule extraction to refresh machine suggestions.
-- The API skips rows already corrected by the user.
grant update (field_value, source_page, evidence, confidence, review_required, updated_at)
on table public.document_extractions to authenticated;
