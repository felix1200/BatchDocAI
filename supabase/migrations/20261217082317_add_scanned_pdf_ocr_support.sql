alter table public.document_pages
  add column if not exists text_source text not null default 'pdf_text',
  add column if not exists ocr_attempts integer not null default 0,
  add column if not exists ocr_error_code text,
  add column if not exists ocr_processed_at timestamptz;

alter table public.document_pages
  drop constraint if exists document_pages_text_source_check;
alter table public.document_pages
  add constraint document_pages_text_source_check
  check (text_source in ('pdf_text','ocr'));

alter table public.document_pages
  drop constraint if exists document_pages_ocr_attempts_check;
alter table public.document_pages
  add constraint document_pages_ocr_attempts_check check (ocr_attempts >= 0);

alter table public.document_files
  add column if not exists ocr_processing_started_at timestamptz;

create index if not exists idx_document_files_ocr_lease
  on public.document_files(status, ocr_processing_started_at);
