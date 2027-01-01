-- Add invoice line-item extraction, explicit reviewed state for human review,
-- and file hashes for duplicate upload detection.
alter table public.document_extractions
  add column if not exists reviewed boolean not null default false,
  add column if not exists reviewed_at timestamptz;

alter table public.document_files
  add column if not exists file_hash text;

create index if not exists document_files_user_file_hash_idx
  on public.document_files(user_id, file_hash)
  where file_hash is not null;

create table if not exists public.document_line_items (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.document_files(id) on delete cascade,
  line_index integer not null check (line_index > 0),
  description text,
  quantity text,
  unit_price text,
  tax_rate text,
  amount text,
  source_page integer,
  evidence text,
  confidence numeric(4,3),
  review_required boolean not null default true,
  user_corrected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(file_id, line_index)
);

create index if not exists document_line_items_file_id_idx
  on public.document_line_items(file_id);

alter table public.document_line_items enable row level security;

drop policy if exists "Users can manage line items for their own files" on public.document_line_items;
create policy "Users can manage line items for their own files"
  on public.document_line_items
  for all
  using (exists (
    select 1 from public.document_files f
    where f.id = document_line_items.file_id and f.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.document_files f
    where f.id = document_line_items.file_id and f.user_id = auth.uid()
  ));
