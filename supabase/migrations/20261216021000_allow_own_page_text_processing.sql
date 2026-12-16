-- Allow signed-in users to save text extraction results only on their own PDF pages.
-- Column-level grants deliberately exclude model_output and all billing fields.

grant update (status, extracted_text, error_code, processing_started_at, processed_at)
on table public.document_pages to authenticated;

create policy "document_pages_update_own_text"
on public.document_pages
for update
to authenticated
using (
  exists (
    select 1
    from public.document_files f
    where f.id = document_pages.file_id
      and f.user_id = (select auth.uid())
      and f.status in ('uploaded', 'queued', 'processing')
  )
)
with check (
  status in ('queued', 'processing', 'completed', 'failed')
  and exists (
    select 1
    from public.document_files f
    where f.id = document_pages.file_id
      and f.user_id = (select auth.uid())
      and f.status in ('uploaded', 'queued', 'processing')
  )
);
