-- Allow owners to correct a file's document type before rule suggestions exist.
-- Keep the update restricted to one column and uploaded files owned by the caller.
grant update (document_type) on table public.document_files to authenticated;

create policy document_files_update_own_type
on public.document_files
for update
to authenticated
using (
  (select auth.uid()) = user_id
  and status = 'uploaded'
  and not exists (
    select 1 from public.document_extractions e
    where e.file_id = document_files.id
  )
)
with check (
  (select auth.uid()) = user_id
  and status = 'uploaded'
  and not exists (
    select 1 from public.document_extractions e
    where e.file_id = document_files.id
  )
);
