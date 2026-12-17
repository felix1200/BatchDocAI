alter table public.document_files
  add column if not exists ai_processing_started_at timestamptz;

create index if not exists idx_document_files_ai_processing_started
  on public.document_files(status, ai_processing_started_at);
