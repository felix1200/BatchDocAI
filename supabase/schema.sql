-- BatchDoc AI database bootstrap snapshot
-- Reconstructed from the live project schema on 2026-12-15.
-- Apply ONLY to a fresh Supabase project. Do not run against the existing live project.
-- Auth users are managed by Supabase Auth; Storage schema is managed by Supabase.

create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.credit_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  debt integer not null default 0 check (debt >= 0),
  updated_at timestamptz not null default now()
);

create table public.credit_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('purchase','reservation','charge','refund','adjustment')),
  amount integer not null check (amount <> 0),
  balance_after integer not null check (balance_after >= 0),
  reference_type text,
  reference_id uuid,
  idempotency_key text unique,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'waffo',
  provider_order_id text unique,
  product_code text not null,
  amount_minor integer not null check (amount_minor > 0),
  provider_product_id text,
  charged_amount_minor bigint,
  refunded_amount_minor bigint not null default 0 check (refunded_amount_minor >= 0),
  refunded_credits integer not null default 0 check (refunded_credits >= 0 and refunded_credits <= credits),
  currency text not null default 'USD',
  credits integer not null check (credits > 0),
  status text not null default 'pending' check (status in ('pending','paid','failed','cancelled','refunded')),
  checkout_url text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'waffo',
  provider_event_id text not null,
  order_id uuid references public.payment_orders(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(provider, provider_event_id)
);

create table public.document_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','uploaded','queued','processing','completed','partially_completed','failed','cancelled')),
  total_files integer not null default 0 check (total_files >= 0),
  total_pages integer not null default 0 check (total_pages >= 0),
  processed_pages integer not null default 0 check (processed_pages >= 0),
  failed_pages integer not null default 0 check (failed_pages >= 0),
  estimated_credits integer not null default 0 check (estimated_credits >= 0),
  reserved_credits integer not null default 0 check (reserved_credits >= 0),
  charged_credits integer not null default 0 check (charged_credits >= 0),
  refunded_credits integer not null default 0 check (refunded_credits >= 0),
  deletion_started_at timestamptz,
  finalization_started_at timestamptz,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  error_code text,
  error_message text
);

create table public.document_files (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.document_jobs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  original_filename text not null,
  storage_path text not null unique,
  file_size bigint not null check (file_size > 0),
  page_count integer not null default 0 check (page_count >= 0),
  mime_type text not null default 'application/pdf',
  document_type text not null check (document_type in ('commercial_invoice','business_contract','purchase_order','unknown')),
  status text not null default 'uploaded' check (status in ('uploaded','queued','processing','completed','partially_completed','failed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.document_pages (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.document_files(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  status text not null default 'queued' check (status in ('queued','processing','completed','failed')),
  extracted_text text,
  model_output jsonb,
  error_code text,
  processing_started_at timestamptz,
  processed_at timestamptz,
  unique(file_id, page_number)
);

create table public.document_extractions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.document_files(id) on delete cascade,
  field_key text not null,
  field_value jsonb,
  source_page integer,
  evidence text,
  confidence numeric(5,4) check (confidence is null or (confidence >= 0 and confidence <= 1)),
  review_required boolean not null default false,
  user_corrected boolean not null default false,
  corrected_value jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(file_id, field_key)
);

create table public.document_processing_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.document_jobs(id) on delete cascade,
  file_id uuid references public.document_files(id) on delete cascade,
  event_type text not null,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_credit_ledger_user_created on public.credit_ledger(user_id, created_at desc);
create index idx_document_extractions_file on public.document_extractions(file_id);
create index idx_document_files_job on public.document_files(job_id);
create index idx_document_jobs_status_created on public.document_jobs(status, created_at);
create index idx_document_jobs_user_created on public.document_jobs(user_id, created_at desc);
create index idx_document_pages_file_status on public.document_pages(file_id, status);

alter table public.profiles enable row level security;
alter table public.credit_accounts enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.payment_orders enable row level security;
alter table public.payment_events enable row level security;
alter table public.document_jobs enable row level security;
alter table public.document_files enable row level security;
alter table public.document_pages enable row level security;
alter table public.document_extractions enable row level security;
alter table public.document_processing_events enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy credit_accounts_select_own on public.credit_accounts for select to authenticated using ((select auth.uid()) = user_id);
create policy credit_ledger_select_own on public.credit_ledger for select to authenticated using ((select auth.uid()) = user_id);
create policy payment_orders_select_own on public.payment_orders for select to authenticated using ((select auth.uid()) = user_id);
-- payment_events intentionally has no client policy; webhook data is server-only.

create policy document_jobs_select_own on public.document_jobs for select to authenticated using ((select auth.uid()) = user_id);
create policy document_jobs_insert_own on public.document_jobs for insert to authenticated with check (
  (select auth.uid()) = user_id and status = 'uploaded'
  and total_files between 1 and 20 and total_pages between 1 and 500
  and estimated_credits = total_pages and processed_pages = 0 and failed_pages = 0
  and reserved_credits = 0 and charged_credits = 0 and refunded_credits = 0
  and error_code is null and error_message is null
);
create policy document_jobs_delete_own on public.document_jobs for delete to authenticated using (
  (select auth.uid()) = user_id and status = 'uploaded'
);

create policy document_files_select_own on public.document_files for select to authenticated using ((select auth.uid()) = user_id);
create policy document_files_update_own_type on public.document_files for update to authenticated
using (
  (select auth.uid()) = user_id
  and status = 'uploaded'
  and not exists (select 1 from public.document_extractions e where e.file_id = document_files.id)
)
with check (
  (select auth.uid()) = user_id
  and status = 'uploaded'
  and not exists (select 1 from public.document_extractions e where e.file_id = document_files.id)
);
create policy document_files_insert_own on public.document_files for insert to authenticated with check (
  (select auth.uid()) = user_id and status = 'uploaded' and completed_at is null
  and mime_type = 'application/pdf'
  and storage_path like ((select auth.uid())::text || '/%')
  and exists (select 1 from public.document_jobs j where j.id = job_id and j.user_id = (select auth.uid()) and j.status = 'uploaded')
);

create policy document_pages_select_own on public.document_pages for select to authenticated using (
  exists (select 1 from public.document_files f where f.id = file_id and f.user_id = (select auth.uid()))
);
create policy document_pages_insert_own on public.document_pages for insert to authenticated with check (
  status = 'queued' and extracted_text is null and model_output is null and error_code is null
  and processing_started_at is null and processed_at is null
  and exists (select 1 from public.document_files f where f.id = file_id and f.user_id = (select auth.uid()) and f.status = 'uploaded')
);

grant insert (file_id, field_key, field_value, source_page, evidence, confidence, review_required)
on table public.document_extractions to authenticated;
grant update (field_value, source_page, evidence, confidence, review_required, updated_at)
on table public.document_extractions to authenticated;
grant update (document_type) on table public.document_files to authenticated;
create policy document_extractions_insert_own on public.document_extractions for insert to authenticated with check (
  exists (select 1 from public.document_files f where f.id = file_id and f.user_id = (select auth.uid()))
);
create policy document_extractions_select_own on public.document_extractions for select to authenticated using (
  exists (select 1 from public.document_files f where f.id = file_id and f.user_id = (select auth.uid()))
);
create policy document_extractions_update_own on public.document_extractions for update to authenticated using (
  exists (select 1 from public.document_files f where f.id = file_id and f.user_id = (select auth.uid()))
) with check (
  exists (select 1 from public.document_files f where f.id = file_id and f.user_id = (select auth.uid()))
);

create policy document_events_select_own on public.document_processing_events for select to authenticated using (
  exists (select 1 from public.document_jobs j where j.id = job_id and j.user_id = (select auth.uid()))
);

create or replace function public.handle_new_batchdoc_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id,email) values(new.id,new.email) on conflict(id) do nothing;
  insert into public.credit_accounts(user_id,balance) values(new.id,0) on conflict(user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_batchdoc_user() from public, anon, authenticated;
create trigger on_auth_user_created_batchdoc after insert on auth.users
for each row execute function public.handle_new_batchdoc_user();

create or replace function public.reserve_document_job_credits(p_job_id uuid, p_user_id uuid)
returns table(job_id uuid, job_status text, reserved integer, remaining_balance integer)
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  v_job public.document_jobs%rowtype;
  v_balance integer;
  v_amount integer;
  v_file_count integer;
  v_page_total integer;
  v_page_rows integer;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'server_only' using errcode='42501';
  end if;
  v_user := p_user_id;
  if v_user is null then raise exception 'user_required' using errcode='22023'; end if;
  select * into v_job from public.document_jobs where id=p_job_id and user_id=v_user for update;
  if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
  if v_job.deletion_started_at is not null then
    raise exception 'document_job_deletion_in_progress' using errcode='22023';
  end if;
  if v_job.finalization_started_at is not null
    and v_job.finalization_started_at > now()-interval '10 minutes' then
    raise exception 'document_job_finalization_in_progress' using errcode='22023';
  end if;
  if v_job.status in ('queued','processing','completed','partially_completed') then
    select balance into v_balance from public.credit_accounts where user_id=v_user;
    return query select v_job.id,v_job.status,v_job.reserved_credits,coalesce(v_balance,0);
    return;
  end if;
  if v_job.status <> 'uploaded' then raise exception 'job_not_reservable' using errcode='22023'; end if;
  select count(*),coalesce(sum(page_count),0) into v_file_count,v_page_total
    from public.document_files where job_id=v_job.id and user_id=v_user and status='uploaded';
  select count(*) into v_page_rows from public.document_pages p
    join public.document_files f on f.id=p.file_id
    where f.job_id=v_job.id and f.user_id=v_user and p.status='queued';
  if v_file_count <> v_job.total_files or v_page_total <> v_job.total_pages
    or v_page_rows <> v_job.total_pages or v_job.estimated_credits <> v_job.total_pages then
    raise exception 'upload_batch_incomplete_or_invalid' using errcode='22023';
  end if;
  v_amount := v_job.estimated_credits;
  select balance into v_balance from public.credit_accounts where user_id=v_user for update;
  if not found then raise exception 'credit_account_not_found' using errcode='P0002'; end if;
  if v_balance < v_amount then raise exception 'insufficient_credits' using errcode='P0001'; end if;
  update public.credit_accounts set balance=balance-v_amount,updated_at=now()
    where user_id=v_user returning balance into v_balance;
  insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
    values(v_user,'reservation',-v_amount,v_balance,'document_job',v_job.id,'reserve:'||v_job.id::text,jsonb_build_object('pages',v_job.total_pages));
  update public.document_jobs set status='queued',reserved_credits=v_amount where id=v_job.id;
  update public.document_files set status='queued' where job_id=v_job.id;
  update public.document_pages p set status='queued' from public.document_files f
    where p.file_id=f.id and f.job_id=v_job.id;
  return query select v_job.id,'queued'::text,v_amount,v_balance;
end;
$$;

create or replace function public.settle_document_job(
  p_job_id uuid, p_status text, p_charged_credits integer,
  p_error_code text default null, p_error_message text default null
) returns void language plpgsql security definer set search_path = public
as $$
declare
  v_job public.document_jobs%rowtype;
  v_refund integer;
  v_balance integer;
begin
  if p_status not in ('completed','partially_completed','failed','cancelled') then
    raise exception 'invalid_final_status' using errcode='22023';
  end if;
  select * into v_job from public.document_jobs where id=p_job_id for update;
  if not found then raise exception 'job_not_found' using errcode='P0002'; end if;
  if v_job.status in ('completed','partially_completed','failed','cancelled') then return; end if;
  if p_charged_credits < 0 or p_charged_credits > v_job.reserved_credits then
    raise exception 'invalid_charge_amount' using errcode='22023';
  end if;
  v_refund := v_job.reserved_credits-p_charged_credits;
  if v_refund > 0 then
    update public.credit_accounts set balance=balance+v_refund,updated_at=now()
      where user_id=v_job.user_id returning balance into v_balance;
    insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
      values(v_job.user_id,'refund',v_refund,v_balance,'document_job',v_job.id,
        'settle-refund:'||v_job.id::text,
        jsonb_build_object('reserved',v_job.reserved_credits,'charged',p_charged_credits));
  end if;
  update public.document_jobs set status=p_status,charged_credits=p_charged_credits,
    refunded_credits=v_refund,completed_at=now(),error_code=p_error_code,error_message=p_error_message
    where id=v_job.id;
end;
$$;

revoke all on function public.reserve_document_job_credits(uuid,uuid) from public, anon, authenticated;
revoke all on function public.settle_document_job(uuid,text,integer,text,text) from public, anon, authenticated;
grant execute on function public.reserve_document_job_credits(uuid,uuid) to service_role;
grant execute on function public.settle_document_job(uuid,text,integer,text,text) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('private-documents','private-documents',false,31457280,array['application/pdf'])
on conflict (id) do update set public=false,file_size_limit=31457280,allowed_mime_types=array['application/pdf'];

create policy private_documents_upload_own on storage.objects for insert to authenticated
with check (bucket_id='private-documents' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy private_documents_read_own on storage.objects for select to authenticated
using (bucket_id='private-documents' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy private_documents_delete_own on storage.objects for delete to authenticated
using (bucket_id='private-documents' and (storage.foldername(name))[1]=(select auth.uid())::text);


-- Free PDF text extraction: users may update only their own page text/status.
-- Deliberately do not grant UPDATE on model_output or billing-related tables.
grant update (status, extracted_text, error_code, processing_started_at, processed_at)
on table public.document_pages to authenticated;

create policy "document_pages_update_own_text"
on public.document_pages
for update
to authenticated
using (
  exists (
    select 1 from public.document_files f
    where f.id = document_pages.file_id
      and f.user_id = (select auth.uid())
      and f.status in ('uploaded', 'queued', 'processing')
  )
)
with check (
  status in ('queued', 'processing', 'completed', 'failed')
  and exists (
    select 1 from public.document_files f
    where f.id = document_pages.file_id
      and f.user_id = (select auth.uid())
      and f.status in ('uploaded', 'queued', 'processing')
  )
);


-- Waffo Pancake credit fulfillment. The webhook route calls this only after
-- verifying the signed raw webhook body. Credits are granted transactionally.
create or replace function public.fulfill_pancake_order(
  p_order_external_id uuid,
  p_provider_order_id text,
  p_provider_event_id text,
  p_payload jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_balance integer;
  v_event_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;
  if p_order_external_id is null or p_provider_event_id is null or length(p_provider_event_id) < 16 then
    raise exception 'invalid_payment_event' using errcode = '22023';
  end if;
  select * into v_order from public.payment_orders where id = p_order_external_id for update;
  if not found then raise exception 'payment_order_not_found' using errcode = 'P0002'; end if;
  if v_order.provider <> 'waffo_pancake' then raise exception 'unexpected_payment_provider' using errcode = '22023'; end if;

  insert into public.payment_events(provider, provider_event_id, order_id, payload)
  values ('waffo_pancake', p_provider_event_id, v_order.id, coalesce(p_payload, '{}'::jsonb))
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event_id;

  if v_event_id is null then return false; end if;
  if v_order.status = 'paid' then
    update public.payment_events set processed_at = now() where id = v_event_id;
    return false;
  end if;
  if v_order.status <> 'pending' then raise exception 'payment_order_not_pending' using errcode = '22023'; end if;

  update public.credit_accounts set balance = balance + v_order.credits, updated_at = now()
  where user_id = v_order.user_id returning balance into v_balance;
  if not found then raise exception 'credit_account_not_found' using errcode = 'P0002'; end if;

  insert into public.credit_ledger(
    user_id, event_type, amount, balance_after, reference_type, reference_id, idempotency_key, metadata
  ) values (
    v_order.user_id, 'purchase', v_order.credits, v_balance, 'payment_order', v_order.id,
    'purchase:' || v_order.id::text,
    jsonb_build_object('provider', 'waffo_pancake', 'provider_order_id', p_provider_order_id,
      'product_code', v_order.product_code, 'amount_minor', v_order.amount_minor, 'currency', v_order.currency)
  );

  update public.payment_orders set status = 'paid',
    provider_order_id = coalesce(p_provider_order_id, provider_order_id),
    paid_at = now(), updated_at = now()
  where id = v_order.id;
  update public.payment_events set processed_at = now() where id = v_event_id;
  return true;
end;
$$;
revoke all on function public.fulfill_pancake_order(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.fulfill_pancake_order(uuid, text, text, jsonb) to service_role;


-- AI extraction lifecycle is isolated from free PDF text extraction.
alter table public.document_pages
  add column if not exists ai_status text not null default 'pending',
  add column if not exists ai_attempts integer not null default 0,
  add column if not exists ai_error_code text,
  add column if not exists ai_processing_started_at timestamptz,
  add column if not exists ai_processed_at timestamptz;

alter table public.document_pages
  drop constraint if exists document_pages_ai_status_check;
alter table public.document_pages
  add constraint document_pages_ai_status_check
  check (ai_status in ('pending','queued','processing','completed','failed'));

alter table public.document_pages
  drop constraint if exists document_pages_ai_attempts_check;
alter table public.document_pages
  add constraint document_pages_ai_attempts_check check (ai_attempts >= 0);

create index if not exists idx_document_pages_ai_status
  on public.document_pages(ai_status, file_id);

create or replace function public.reserve_document_job_credits(p_job_id uuid, p_user_id uuid)
returns table(job_id uuid, job_status text, reserved integer, remaining_balance integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.document_jobs%rowtype;
  v_balance integer;
  v_amount integer;
  v_file_count integer;
  v_page_total integer;
  v_page_rows integer;
  v_ready_pages integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'user_required' using errcode = '22023';
  end if;

  select * into v_job
  from public.document_jobs
  where id = p_job_id and user_id = p_user_id
  for update;
  if not found then
    raise exception 'job_not_found' using errcode = 'P0002';
  end if;

  if v_job.status in ('queued','processing','completed','partially_completed') then
    select balance into v_balance from public.credit_accounts where user_id = p_user_id;
    return query select v_job.id, v_job.status, v_job.reserved_credits, coalesce(v_balance,0);
    return;
  end if;
  if v_job.status <> 'uploaded' then
    raise exception 'job_not_reservable' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(page_count),0)
  into v_file_count, v_page_total
  from public.document_files
  where job_id = v_job.id and user_id = p_user_id and status = 'uploaded';

  select count(*),
         count(*) filter (where p.status = 'completed' and nullif(btrim(p.extracted_text),'') is not null)
  into v_page_rows, v_ready_pages
  from public.document_pages p
  join public.document_files f on f.id = p.file_id
  where f.job_id = v_job.id and f.user_id = p_user_id;

  if v_file_count <> v_job.total_files
    or v_page_total <> v_job.total_pages
    or v_page_rows <> v_job.total_pages
    or v_ready_pages <> v_job.total_pages
    or v_job.estimated_credits <> v_job.total_pages then
    raise exception 'text_extraction_incomplete_or_invalid' using errcode = '22023';
  end if;

  v_amount := v_job.estimated_credits;
  select balance into v_balance
  from public.credit_accounts
  where user_id = p_user_id
  for update;
  if not found then
    raise exception 'credit_account_not_found' using errcode = 'P0002';
  end if;
  if v_balance < v_amount then
    raise exception 'insufficient_credits' using errcode = 'P0001';
  end if;

  update public.credit_accounts
  set balance = balance - v_amount, updated_at = now()
  where user_id = p_user_id
  returning balance into v_balance;

  insert into public.credit_ledger(
    user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata
  ) values (
    p_user_id,'reservation',-v_amount,v_balance,'document_job',v_job.id,
    'reserve:' || v_job.id::text,
    jsonb_build_object('pages',v_job.total_pages,'billing_stage','ai_extraction')
  );

  update public.document_jobs
  set status = 'queued', reserved_credits = v_amount, started_at = coalesce(started_at,now())
  where id = v_job.id;

  update public.document_files
  set status = 'queued'
  where job_id = v_job.id and user_id = p_user_id;

  update public.document_pages p
  set ai_status = 'queued', ai_error_code = null, ai_processing_started_at = null, ai_processed_at = null
  from public.document_files f
  where p.file_id = f.id and f.job_id = v_job.id and f.user_id = p_user_id;

  return query select v_job.id,'queued'::text,v_amount,v_balance;
end;
$$;

create or replace function public.settle_document_job(
  p_job_id uuid,
  p_status text,
  p_charged_credits integer,
  p_error_code text default null,
  p_error_message text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.document_jobs%rowtype;
  v_refund integer;
  v_balance integer;
  v_completed_pages integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;
  if p_status not in ('completed','partially_completed','failed','cancelled') then
    raise exception 'invalid_final_status' using errcode = '22023';
  end if;

  select * into v_job from public.document_jobs where id = p_job_id for update;
  if not found then
    raise exception 'job_not_found' using errcode = 'P0002';
  end if;
  if v_job.status in ('completed','partially_completed','failed','cancelled') then
    return;
  end if;
  if v_job.status not in ('queued','processing') then
    raise exception 'job_not_in_progress' using errcode = '22023';
  end if;
  if p_charged_credits < 0 or p_charged_credits > v_job.reserved_credits then
    raise exception 'invalid_charge_amount' using errcode = '22023';
  end if;

  select count(*) into v_completed_pages
  from public.document_pages p
  join public.document_files f on f.id = p.file_id
  where f.job_id = v_job.id and p.ai_status = 'completed';

  if p_charged_credits <> v_completed_pages then
    raise exception 'charge_must_match_completed_pages' using errcode = '22023';
  end if;
  if p_status = 'completed' and v_completed_pages <> v_job.total_pages then
    raise exception 'completed_job_has_unfinished_pages' using errcode = '22023';
  end if;
  if p_status = 'partially_completed' and (v_completed_pages = 0 or v_completed_pages >= v_job.total_pages) then
    raise exception 'invalid_partial_completion' using errcode = '22023';
  end if;
  if p_status = 'failed' and v_completed_pages <> 0 then
    raise exception 'failed_job_has_completed_pages' using errcode = '22023';
  end if;

  update public.document_pages
  set ai_status = 'failed',
      ai_error_code = coalesce(ai_error_code,p_error_code,'processing_incomplete'),
      ai_processed_at = coalesce(ai_processed_at,now())
  where file_id in (select id from public.document_files where job_id = v_job.id)
    and ai_status in ('pending','queued','processing');

  v_refund := v_job.reserved_credits - p_charged_credits;
  if v_refund > 0 then
    update public.credit_accounts
    set balance = balance + v_refund, updated_at = now()
    where user_id = v_job.user_id
    returning balance into v_balance;

    insert into public.credit_ledger(
      user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata
    ) values (
      v_job.user_id,'refund',v_refund,v_balance,'document_job',v_job.id,
      'settle-refund:' || v_job.id::text,
      jsonb_build_object('reserved',v_job.reserved_credits,'charged',p_charged_credits,'completed_pages',v_completed_pages)
    );
  end if;

  update public.document_jobs
  set status = p_status,
      processed_pages = v_completed_pages,
      failed_pages = greatest(v_job.total_pages - v_completed_pages,0),
      charged_credits = p_charged_credits,
      refunded_credits = v_refund,
      completed_at = now(),
      error_code = p_error_code,
      error_message = p_error_message
  where id = v_job.id;
end;
$$;

revoke all on function public.reserve_document_job_credits(uuid,uuid) from public, anon, authenticated;
revoke all on function public.settle_document_job(uuid,text,integer,text,text) from public, anon, authenticated;
grant execute on function public.reserve_document_job_credits(uuid,uuid) to service_role;
grant execute on function public.settle_document_job(uuid,text,integer,text,text) to service_role;


-- AI file-level lease used to recover interrupted serverless processing.
alter table public.document_files add column if not exists ai_processing_started_at timestamptz;
create index if not exists idx_document_files_ai_processing_started on public.document_files(status, ai_processing_started_at);


-- Waffo amount verification, refunds, and debt-aware credit accounting.
alter table public.credit_accounts
  add column if not exists debt integer not null default 0;
alter table public.credit_accounts
  drop constraint if exists credit_accounts_debt_check;
alter table public.credit_accounts
  add constraint credit_accounts_debt_check check (debt >= 0);

alter table public.payment_orders
  add column if not exists charged_amount_minor bigint,
  add column if not exists refunded_amount_minor bigint not null default 0,
  add column if not exists refunded_credits integer not null default 0;

alter table public.payment_orders
  drop constraint if exists payment_orders_refunded_amount_minor_check;
alter table public.payment_orders
  add constraint payment_orders_refunded_amount_minor_check check (refunded_amount_minor >= 0);
alter table public.payment_orders
  drop constraint if exists payment_orders_refunded_credits_check;
alter table public.payment_orders
  add constraint payment_orders_refunded_credits_check check (refunded_credits >= 0 and refunded_credits <= credits);

create or replace function public.fulfill_pancake_order(
  p_order_external_id uuid,
  p_provider_order_id text,
  p_provider_event_id text,
  p_charged_amount_minor bigint,
  p_currency text,
  p_payload jsonb
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_balance integer;
  v_debt integer;
  v_repaid integer;
  v_event_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;
  if p_order_external_id is null or p_provider_order_id is null or length(p_provider_order_id) = 0
    or p_provider_event_id is null or length(p_provider_event_id) < 16
    or p_charged_amount_minor is null or p_charged_amount_minor <= 0
    or upper(coalesce(p_currency,'')) <> 'USD' then
    raise exception 'invalid_payment_event' using errcode = '22023';
  end if;
  select * into v_order from public.payment_orders where id=p_order_external_id for update;
  if not found then raise exception 'payment_order_not_found' using errcode = 'P0002'; end if;
  if v_order.provider <> 'waffo_pancake' then raise exception 'unexpected_payment_provider' using errcode = '22023'; end if;
  if upper(v_order.currency) <> upper(p_currency) or p_charged_amount_minor <> v_order.amount_minor then
    raise exception 'payment_amount_or_currency_mismatch' using errcode = '22023';
  end if;

  insert into public.payment_events(provider,provider_event_id,order_id,payload)
  values ('waffo_pancake',p_provider_event_id,v_order.id,coalesce(p_payload,'{}'::jsonb))
  on conflict (provider,provider_event_id) do nothing returning id into v_event_id;
  if v_event_id is null then return false; end if;
  if v_order.status in ('paid','refunded') then
    update public.payment_events set processed_at=now() where id=v_event_id;
    return false;
  end if;
  if v_order.status <> 'pending' then raise exception 'payment_order_not_pending' using errcode = '22023'; end if;

  select balance,debt into v_balance,v_debt
  from public.credit_accounts where user_id=v_order.user_id for update;
  if not found then raise exception 'credit_account_not_found' using errcode = 'P0002'; end if;
  v_repaid := least(v_debt,v_order.credits);
  update public.credit_accounts
  set balance=balance+v_order.credits-v_repaid,debt=debt-v_repaid,updated_at=now()
  where user_id=v_order.user_id returning balance,debt into v_balance,v_debt;

  insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
  values (v_order.user_id,'purchase',v_order.credits,v_balance,'payment_order',v_order.id,
    'purchase:'||v_order.id::text,
    jsonb_build_object('provider','waffo_pancake','provider_order_id',p_provider_order_id,
      'product_code',v_order.product_code,'amount_minor',v_order.amount_minor,
      'charged_amount_minor',p_charged_amount_minor,'currency',v_order.currency,
      'debt_repaid',v_repaid,'debt_after',v_debt));
  update public.payment_orders set status='paid',provider_order_id=p_provider_order_id,
    charged_amount_minor=p_charged_amount_minor,paid_at=now(),updated_at=now() where id=v_order.id;
  update public.payment_events set processed_at=now() where id=v_event_id;
  return true;
end;
$$;

create or replace function public.refund_pancake_order(
  p_order_external_id uuid,p_provider_order_id text,p_provider_event_id text,
  p_refunded_amount_minor bigint,p_original_charged_amount_minor bigint,p_currency text,p_payload jsonb
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_event_id uuid;
  v_cumulative_refund bigint;
  v_target_reversed integer;
  v_delta integer;
  v_balance integer;
  v_debt integer;
  v_taken integer;
  v_shortfall integer;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;
  if p_order_external_id is null or p_provider_event_id is null or length(p_provider_event_id)<16
    or p_refunded_amount_minor is null or p_refunded_amount_minor<=0
    or p_original_charged_amount_minor is null or p_original_charged_amount_minor<=0
    or upper(coalesce(p_currency,''))<>'USD' then
    raise exception 'invalid_refund_event' using errcode = '22023';
  end if;
  select * into v_order from public.payment_orders where id=p_order_external_id for update;
  if not found then raise exception 'payment_order_not_found' using errcode = 'P0002'; end if;
  if v_order.provider<>'waffo_pancake' then raise exception 'unexpected_payment_provider' using errcode = '22023'; end if;
  if v_order.status not in ('paid','refunded') then raise exception 'payment_order_not_paid' using errcode = '22023'; end if;
  if v_order.charged_amount_minor is null
    or p_original_charged_amount_minor<>v_order.charged_amount_minor
    or p_original_charged_amount_minor<>v_order.amount_minor
    or upper(v_order.currency)<>upper(p_currency) then
    raise exception 'refund_original_payment_mismatch' using errcode = '22023';
  end if;

  insert into public.payment_events(provider,provider_event_id,order_id,payload)
  values ('waffo_pancake',p_provider_event_id,v_order.id,coalesce(p_payload,'{}'::jsonb))
  on conflict (provider,provider_event_id) do nothing returning id into v_event_id;
  if v_event_id is null then return false; end if;

  v_cumulative_refund:=v_order.refunded_amount_minor+p_refunded_amount_minor;
  if v_cumulative_refund>v_order.charged_amount_minor then
    raise exception 'refund_exceeds_original_charge' using errcode = '22023';
  end if;
  v_target_reversed:=least(v_order.credits,
    ceil((v_order.credits::numeric*v_cumulative_refund::numeric)/v_order.charged_amount_minor::numeric)::integer);
  v_delta:=v_target_reversed-v_order.refunded_credits;
  if v_delta<0 then raise exception 'refund_credit_regression' using errcode = '22023'; end if;

  if v_delta>0 then
    select balance,debt into v_balance,v_debt from public.credit_accounts
    where user_id=v_order.user_id for update;
    if not found then raise exception 'credit_account_not_found' using errcode = 'P0002'; end if;
    v_taken:=least(v_balance,v_delta);
    v_shortfall:=v_delta-v_taken;
    update public.credit_accounts set balance=balance-v_taken,debt=debt+v_shortfall,updated_at=now()
    where user_id=v_order.user_id returning balance,debt into v_balance,v_debt;
    insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
    values (v_order.user_id,'refund',-v_delta,v_balance,'payment_order',v_order.id,
      'refund:'||v_order.id::text||':'||p_provider_event_id,
      jsonb_build_object('provider','waffo_pancake','provider_order_id',p_provider_order_id,
        'refund_amount_minor',p_refunded_amount_minor,'cumulative_refund_minor',v_cumulative_refund,
        'credits_reversed',v_delta,'debt_incurred',v_shortfall,'debt_after',v_debt));
  end if;

  update public.payment_orders set refunded_amount_minor=v_cumulative_refund,refunded_credits=v_target_reversed,
    status=case when v_cumulative_refund=v_order.charged_amount_minor then 'refunded' else 'paid' end,
    updated_at=now() where id=v_order.id;
  update public.payment_events set processed_at=now() where id=v_event_id;
  return true;
end;
$$;

revoke all on function public.fulfill_pancake_order(uuid,text,text,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.fulfill_pancake_order(uuid,text,text,bigint,text,jsonb) to service_role;
revoke all on function public.refund_pancake_order(uuid,text,text,bigint,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.refund_pancake_order(uuid,text,text,bigint,bigint,text,jsonb) to service_role;


-- Remove the legacy unsecured-signature RPC overload and bind fulfillment to the exact configured Waffo product.
drop function if exists public.fulfill_pancake_order(uuid,text,text,jsonb);

alter table public.payment_orders
  add column if not exists provider_product_id text;

drop function if exists public.fulfill_pancake_order(uuid,text,text,bigint,text,jsonb);

create or replace function public.fulfill_pancake_order(
  p_order_external_id uuid,p_provider_order_id text,p_provider_event_id text,
  p_charged_amount_minor bigint,p_currency text,p_product_id text,p_product_code text,p_payload jsonb
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_balance integer;
  v_debt integer;
  v_repaid integer;
  v_event_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;
  if p_order_external_id is null or p_provider_order_id is null or length(p_provider_order_id)=0
    or p_provider_event_id is null or length(p_provider_event_id)<16
    or p_charged_amount_minor is null or p_charged_amount_minor<=0
    or upper(coalesce(p_currency,''))<>'USD'
    or p_product_id is null or p_product_code is null then
    raise exception 'invalid_payment_event' using errcode = '22023';
  end if;
  select * into v_order from public.payment_orders where id=p_order_external_id for update;
  if not found then raise exception 'payment_order_not_found' using errcode = 'P0002'; end if;
  if v_order.provider<>'waffo_pancake' then raise exception 'unexpected_payment_provider' using errcode = '22023'; end if;
  if upper(v_order.currency)<>upper(p_currency)
    or p_charged_amount_minor<>v_order.amount_minor
    or p_product_id<>v_order.provider_product_id
    or p_product_code<>v_order.product_code then
    raise exception 'payment_order_integrity_mismatch' using errcode = '22023';
  end if;

  insert into public.payment_events(provider,provider_event_id,order_id,payload)
  values ('waffo_pancake',p_provider_event_id,v_order.id,coalesce(p_payload,'{}'::jsonb))
  on conflict (provider,provider_event_id) do nothing returning id into v_event_id;
  if v_event_id is null then return false; end if;
  if v_order.status in ('paid','refunded') then
    update public.payment_events set processed_at=now() where id=v_event_id;
    return false;
  end if;
  if v_order.status<>'pending' then raise exception 'payment_order_not_pending' using errcode = '22023'; end if;

  select balance,debt into v_balance,v_debt from public.credit_accounts
  where user_id=v_order.user_id for update;
  if not found then raise exception 'credit_account_not_found' using errcode = 'P0002'; end if;
  v_repaid:=least(v_debt,v_order.credits);
  update public.credit_accounts set balance=balance+v_order.credits-v_repaid,
    debt=debt-v_repaid,updated_at=now()
  where user_id=v_order.user_id returning balance,debt into v_balance,v_debt;

  insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
  values (v_order.user_id,'purchase',v_order.credits,v_balance,'payment_order',v_order.id,
    'purchase:'||v_order.id::text,
    jsonb_build_object('provider','waffo_pancake','provider_order_id',p_provider_order_id,
      'product_code',v_order.product_code,'provider_product_id',v_order.provider_product_id,
      'amount_minor',v_order.amount_minor,'charged_amount_minor',p_charged_amount_minor,
      'currency',v_order.currency,'debt_repaid',v_repaid,'debt_after',v_debt));
  update public.payment_orders set status='paid',provider_order_id=p_provider_order_id,
    charged_amount_minor=p_charged_amount_minor,paid_at=now(),updated_at=now()
  where id=v_order.id;
  update public.payment_events set processed_at=now() where id=v_event_id;
  return true;
end;
$$;

revoke all on function public.fulfill_pancake_order(uuid,text,text,bigint,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.fulfill_pancake_order(uuid,text,text,bigint,text,text,text,jsonb) to service_role;


-- Scanned PDF OCR state and per-file resumable lease.
alter table public.document_pages add column if not exists text_source text not null default 'pdf_text', add column if not exists ocr_attempts integer not null default 0, add column if not exists ocr_error_code text, add column if not exists ocr_processed_at timestamptz;
alter table public.document_pages drop constraint if exists document_pages_text_source_check;
alter table public.document_pages add constraint document_pages_text_source_check check (text_source in ('pdf_text','ocr'));
alter table public.document_pages drop constraint if exists document_pages_ocr_attempts_check;
alter table public.document_pages add constraint document_pages_ocr_attempts_check check (ocr_attempts >= 0);
alter table public.document_files add column if not exists ocr_processing_started_at timestamptz;
create index if not exists idx_document_files_ocr_lease on public.document_files(status, ocr_processing_started_at);


-- Debt-aware AI settlement refunds and Waffo provider-order identity validation.
create or replace function public.settle_document_job(
  p_job_id uuid,p_status text,p_charged_credits integer,
  p_error_code text default null,p_error_message text default null
) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_job public.document_jobs%rowtype;
  v_refund integer;
  v_balance integer;
  v_debt integer;
  v_debt_repaid integer;
  v_completed_pages integer;
begin
  if auth.role() <> 'service_role' then raise exception 'server_only' using errcode = '42501'; end if;
  if p_status not in ('completed','partially_completed','failed','cancelled') then
    raise exception 'invalid_final_status' using errcode = '22023';
  end if;
  select * into v_job from public.document_jobs where id=p_job_id for update;
  if not found then raise exception 'job_not_found' using errcode = 'P0002'; end if;
  if v_job.status in ('completed','partially_completed','failed','cancelled') then return; end if;
  if v_job.status not in ('queued','processing') then raise exception 'job_not_in_progress' using errcode = '22023'; end if;
  if p_charged_credits<0 or p_charged_credits>v_job.reserved_credits then
    raise exception 'invalid_charge_amount' using errcode = '22023';
  end if;
  select count(*) into v_completed_pages
  from public.document_pages p join public.document_files f on f.id=p.file_id
  where f.job_id=v_job.id and p.ai_status='completed';
  if p_charged_credits<>v_completed_pages then raise exception 'charge_must_match_completed_pages' using errcode = '22023'; end if;
  if p_status='completed' and v_completed_pages<>v_job.total_pages then raise exception 'completed_job_has_unfinished_pages' using errcode = '22023'; end if;
  if p_status='partially_completed' and (v_completed_pages=0 or v_completed_pages>=v_job.total_pages) then raise exception 'invalid_partial_completion' using errcode = '22023'; end if;
  if p_status='failed' and v_completed_pages<>0 then raise exception 'failed_job_has_completed_pages' using errcode = '22023'; end if;

  update public.document_pages
  set ai_status='failed',ai_error_code=coalesce(ai_error_code,p_error_code,'processing_incomplete'),
      ai_processed_at=coalesce(ai_processed_at,now())
  where file_id in (select id from public.document_files where job_id=v_job.id)
    and ai_status in ('pending','queued','processing');

  v_refund:=v_job.reserved_credits-p_charged_credits;
  if v_refund>0 then
    select balance,debt into v_balance,v_debt from public.credit_accounts
    where user_id=v_job.user_id for update;
    if not found then raise exception 'credit_account_not_found' using errcode = 'P0002'; end if;
    v_debt_repaid:=least(v_debt,v_refund);
    update public.credit_accounts
    set balance=balance+v_refund-v_debt_repaid,debt=debt-v_debt_repaid,updated_at=now()
    where user_id=v_job.user_id returning balance,debt into v_balance,v_debt;
    insert into public.credit_ledger(
      user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata
    ) values (
      v_job.user_id,'refund',v_refund,v_balance,'document_job',v_job.id,
      'settle-refund:'||v_job.id::text,
      jsonb_build_object('reserved',v_job.reserved_credits,'charged',p_charged_credits,
        'completed_pages',v_completed_pages,'debt_repaid',v_debt_repaid,'debt_after',v_debt)
    );
  end if;
  update public.document_jobs
  set status=p_status,processed_pages=v_completed_pages,
      failed_pages=greatest(v_job.total_pages-v_completed_pages,0),
      charged_credits=p_charged_credits,refunded_credits=v_refund,
      completed_at=now(),error_code=p_error_code,error_message=p_error_message
  where id=v_job.id;
end;
$$;

create or replace function public.refund_pancake_order(
  p_order_external_id uuid,p_provider_order_id text,p_provider_event_id text,
  p_refunded_amount_minor bigint,p_original_charged_amount_minor bigint,p_currency text,p_payload jsonb
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_event_id uuid;
  v_cumulative_refund bigint;
  v_target_reversed integer;
  v_delta integer;
  v_balance integer;
  v_debt integer;
  v_taken integer;
  v_shortfall integer;
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' then raise exception 'server_only' using errcode = '42501'; end if;
  if p_order_external_id is null or p_provider_order_id is null
    or p_provider_event_id is null or length(p_provider_event_id)<16
    or p_refunded_amount_minor is null or p_refunded_amount_minor<=0
    or p_original_charged_amount_minor is null or p_original_charged_amount_minor<=0
    or upper(coalesce(p_currency,''))<>'USD' then
    raise exception 'invalid_refund_event' using errcode = '22023';
  end if;
  select * into v_order from public.payment_orders where id=p_order_external_id for update;
  if not found then raise exception 'payment_order_not_found' using errcode = 'P0002'; end if;
  if v_order.provider<>'waffo_pancake' then raise exception 'unexpected_payment_provider' using errcode = '22023'; end if;
  if v_order.status not in ('paid','refunded') then raise exception 'payment_order_not_paid' using errcode = '22023'; end if;
  if v_order.provider_order_id is null or p_provider_order_id<>v_order.provider_order_id then
    raise exception 'refund_provider_order_mismatch' using errcode = '22023';
  end if;
  if v_order.charged_amount_minor is null
    or p_original_charged_amount_minor<>v_order.charged_amount_minor
    or p_original_charged_amount_minor<>v_order.amount_minor
    or upper(v_order.currency)<>upper(p_currency) then
    raise exception 'refund_original_payment_mismatch' using errcode = '22023';
  end if;
  insert into public.payment_events(provider,provider_event_id,order_id,payload)
  values ('waffo_pancake',p_provider_event_id,v_order.id,coalesce(p_payload,'{}'::jsonb))
  on conflict (provider,provider_event_id) do nothing returning id into v_event_id;
  if v_event_id is null then return false; end if;
  v_cumulative_refund:=v_order.refunded_amount_minor+p_refunded_amount_minor;
  if v_cumulative_refund>v_order.charged_amount_minor then raise exception 'refund_exceeds_original_charge' using errcode = '22023'; end if;
  v_target_reversed:=least(v_order.credits,
    ceil((v_order.credits::numeric*v_cumulative_refund::numeric)/v_order.charged_amount_minor::numeric)::integer);
  v_delta:=v_target_reversed-v_order.refunded_credits;
  if v_delta<0 then raise exception 'refund_credit_regression' using errcode = '22023'; end if;
  if v_delta>0 then
    select balance,debt into v_balance,v_debt from public.credit_accounts where user_id=v_order.user_id for update;
    if not found then raise exception 'credit_account_not_found' using errcode = 'P0002'; end if;
    v_taken:=least(v_balance,v_delta);
    v_shortfall:=v_delta-v_taken;
    update public.credit_accounts set balance=balance-v_taken,debt=debt+v_shortfall,updated_at=now()
    where user_id=v_order.user_id returning balance,debt into v_balance,v_debt;
    insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
    values (v_order.user_id,'refund',-v_delta,v_balance,'payment_order',v_order.id,
      'refund:'||v_order.id::text||':'||p_provider_event_id,
      jsonb_build_object('provider','waffo_pancake','provider_order_id',p_provider_order_id,
        'refund_amount_minor',p_refunded_amount_minor,'cumulative_refund_minor',v_cumulative_refund,
        'credits_reversed',v_delta,'debt_incurred',v_shortfall,'debt_after',v_debt));
  end if;
  update public.payment_orders set refunded_amount_minor=v_cumulative_refund,refunded_credits=v_target_reversed,
    status=case when v_cumulative_refund=v_order.charged_amount_minor then 'refunded' else 'paid' end,
    updated_at=now() where id=v_order.id;
  update public.payment_events set processed_at=now() where id=v_event_id;
  return true;
end;
$$;

revoke all on function public.settle_document_job(uuid,text,integer,text,text) from public,anon,authenticated;
grant execute on function public.settle_document_job(uuid,text,integer,text,text) to service_role;
revoke all on function public.refund_pancake_order(uuid,text,text,bigint,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.refund_pancake_order(uuid,text,text,bigint,bigint,text,jsonb) to service_role;


-- Payment webhook events requiring manual reconciliation are stored in a private service-role-only table.
create table if not exists public.payment_reconciliation_issues (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  event_type text not null,
  order_id uuid references public.payment_orders(id) on delete set null,
  issue_code text not null,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution_notes text,
  constraint payment_reconciliation_issues_provider_event_key unique (provider, provider_event_id)
);
alter table public.payment_reconciliation_issues enable row level security;
revoke all on public.payment_reconciliation_issues from public, anon, authenticated;
grant select, insert, update on public.payment_reconciliation_issues to service_role;
create index if not exists idx_payment_reconciliation_issues_open
  on public.payment_reconciliation_issues(received_at desc)
  where resolved_at is null;


-- Covering indexes for document and payment foreign keys.
create index if not exists idx_document_files_user_id on public.document_files(user_id);
create index if not exists idx_document_processing_events_file_id on public.document_processing_events(file_id);
create index if not exists idx_document_processing_events_job_id on public.document_processing_events(job_id);
create index if not exists idx_payment_events_order_id on public.payment_events(order_id);
create index if not exists idx_payment_orders_user_id on public.payment_orders(user_id);
create index if not exists idx_payment_reconciliation_issues_order_id on public.payment_reconciliation_issues(order_id);


-- Round proportional credit reversals down to whole credits for partial refunds.
create or replace function public.refund_pancake_order(
  p_order_external_id uuid,p_provider_order_id text,p_provider_event_id text,
  p_refunded_amount_minor bigint,p_original_charged_amount_minor bigint,p_currency text,p_payload jsonb
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  v_order public.payment_orders%rowtype;
  v_event_id uuid;
  v_cumulative_refund bigint;
  v_target_reversed integer;
  v_delta integer;
  v_balance integer;
  v_debt integer;
  v_taken integer;
  v_shortfall integer;
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' then raise exception 'server_only' using errcode = '42501'; end if;
  if p_order_external_id is null or p_provider_order_id is null
    or p_provider_event_id is null or length(p_provider_event_id)<16
    or p_refunded_amount_minor is null or p_refunded_amount_minor<=0
    or p_original_charged_amount_minor is null or p_original_charged_amount_minor<=0
    or upper(coalesce(p_currency,''))<>'USD' then
    raise exception 'invalid_refund_event' using errcode = '22023';
  end if;
  select * into v_order from public.payment_orders where id=p_order_external_id for update;
  if not found then raise exception 'payment_order_not_found' using errcode = 'P0002'; end if;
  if v_order.provider<>'waffo_pancake' then raise exception 'unexpected_payment_provider' using errcode = '22023'; end if;
  if v_order.status not in ('paid','refunded') then raise exception 'payment_order_not_paid' using errcode = '22023'; end if;
  if v_order.provider_order_id is null or p_provider_order_id<>v_order.provider_order_id then
    raise exception 'refund_provider_order_mismatch' using errcode = '22023';
  end if;
  if v_order.charged_amount_minor is null
    or p_original_charged_amount_minor<>v_order.charged_amount_minor
    or p_original_charged_amount_minor<>v_order.amount_minor
    or upper(v_order.currency)<>upper(p_currency) then
    raise exception 'refund_original_payment_mismatch' using errcode = '22023';
  end if;
  insert into public.payment_events(provider,provider_event_id,order_id,payload)
  values ('waffo_pancake',p_provider_event_id,v_order.id,coalesce(p_payload,'{}'::jsonb))
  on conflict (provider,provider_event_id) do nothing returning id into v_event_id;
  if v_event_id is null then return false; end if;
  v_cumulative_refund:=v_order.refunded_amount_minor+p_refunded_amount_minor;
  if v_cumulative_refund>v_order.charged_amount_minor then raise exception 'refund_exceeds_original_charge' using errcode = '22023'; end if;
  v_target_reversed:=least(v_order.credits,
    floor((v_order.credits::numeric*v_cumulative_refund::numeric)/v_order.charged_amount_minor::numeric)::integer);
  v_delta:=v_target_reversed-v_order.refunded_credits;
  if v_delta<0 then raise exception 'refund_credit_regression' using errcode = '22023'; end if;
  if v_delta>0 then
    select balance,debt into v_balance,v_debt from public.credit_accounts where user_id=v_order.user_id for update;
    if not found then raise exception 'credit_account_not_found' using errcode = 'P0002'; end if;
    v_taken:=least(v_balance,v_delta);
    v_shortfall:=v_delta-v_taken;
    update public.credit_accounts set balance=balance-v_taken,debt=debt+v_shortfall,updated_at=now()
    where user_id=v_order.user_id returning balance,debt into v_balance,v_debt;
    insert into public.credit_ledger(user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata)
    values (v_order.user_id,'refund',-v_delta,v_balance,'payment_order',v_order.id,
      'refund:'||v_order.id::text||':'||p_provider_event_id,
      jsonb_build_object('provider','waffo_pancake','provider_order_id',p_provider_order_id,
        'refund_amount_minor',p_refunded_amount_minor,'cumulative_refund_minor',v_cumulative_refund,
        'credits_reversed',v_delta,'debt_incurred',v_shortfall,'debt_after',v_debt));
  end if;
  update public.payment_orders set refunded_amount_minor=v_cumulative_refund,refunded_credits=v_target_reversed,
    status=case when v_cumulative_refund=v_order.charged_amount_minor then 'refunded' else 'paid' end,
    updated_at=now() where id=v_order.id;
  update public.payment_events set processed_at=now() where id=v_event_id;
  return true;
end;
$$;
revoke all on function public.refund_pancake_order(uuid,text,text,bigint,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.refund_pancake_order(uuid,text,text,bigint,bigint,text,jsonb) to service_role;


-- Serialize OCR startup with deletion and upload cancellation.
create or replace function public.acquire_document_file_ocr_lease(
  p_job_id uuid,p_file_id uuid,p_user_id uuid
) returns boolean language plpgsql security definer set search_path=public
as $$
declare v_job public.document_jobs%rowtype; v_updated_id uuid;
begin
  if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
  if p_user_id is null then raise exception 'user_required' using errcode='22023'; end if;
  select * into v_job from public.document_jobs where id=p_job_id and user_id=p_user_id for update;
  if not found or v_job.status <> 'uploaded' then return false; end if;
  if v_job.deletion_started_at is not null and v_job.deletion_started_at > now()-interval '10 minutes' then return false; end if;
  if v_job.finalization_started_at is not null and v_job.finalization_started_at > now()-interval '10 minutes' then return false; end if;
  if v_job.deletion_started_at is not null or v_job.finalization_started_at is not null then
    update public.document_jobs set deletion_started_at=null,finalization_started_at=null where id=p_job_id and user_id=p_user_id;
  end if;
  update public.document_files set ocr_processing_started_at=now()
    where id=p_file_id and job_id=p_job_id and user_id=p_user_id
      and (ocr_processing_started_at is null or ocr_processing_started_at < now()-interval '10 minutes')
    returning id into v_updated_id;
  return v_updated_id is not null;
end;
$$;

create or replace function public.acquire_document_job_deletion_lock(
  p_job_id uuid,p_user_id uuid,p_uploaded_only boolean default false
) returns text language plpgsql security definer set search_path=public
as $$
declare v_job public.document_jobs%rowtype;
begin
  if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
  if p_user_id is null then raise exception 'user_required' using errcode='22023'; end if;
  select * into v_job from public.document_jobs where id=p_job_id and user_id=p_user_id for update;
  if not found then return 'not_found'; end if;
  if v_job.deletion_started_at is not null and v_job.deletion_started_at > now()-interval '10 minutes' then return 'already_deleting'; end if;
  if v_job.finalization_started_at is not null and v_job.finalization_started_at > now()-interval '10 minutes' then return 'finalization_active'; end if;
  if p_uploaded_only and v_job.status <> 'uploaded' then return 'invalid_status'; end if;
  if not p_uploaded_only and v_job.status in ('queued','processing') then return 'processing'; end if;
  if exists(select 1 from public.document_files f where f.job_id=p_job_id and f.user_id=p_user_id
    and f.ocr_processing_started_at > now()-interval '10 minutes') then return 'ocr_active'; end if;
  update public.document_jobs set deletion_started_at=now(),finalization_started_at=null
    where id=p_job_id and user_id=p_user_id;
  return 'acquired';
end;
$$;

create or replace function public.release_document_job_deletion_lock(
  p_job_id uuid,p_user_id uuid
) returns void language plpgsql security definer set search_path=public
as $$
begin
  if current_setting('request.jwt.claim.role',true) <> 'service_role' then
    raise exception 'server_only' using errcode='42501';
  end if;
  update public.document_jobs set deletion_started_at=null where id=p_job_id and user_id=p_user_id;
end;
$$;

revoke all on function public.acquire_document_file_ocr_lease(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.acquire_document_job_deletion_lock(uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.release_document_job_deletion_lock(uuid,uuid) from public,anon,authenticated;
grant execute on function public.acquire_document_file_ocr_lease(uuid,uuid,uuid) to service_role;
grant execute on function public.acquire_document_job_deletion_lock(uuid,uuid,boolean) to service_role;
grant execute on function public.release_document_job_deletion_lock(uuid,uuid) to service_role;


create or replace function public.acquire_document_job_finalization_lock(p_job_id uuid,p_user_id uuid)
returns text language plpgsql security definer set search_path=public
as $$
declare v_job public.document_jobs%rowtype;
begin
  if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
  if p_user_id is null then raise exception 'user_required' using errcode='22023'; end if;
  select * into v_job from public.document_jobs where id=p_job_id and user_id=p_user_id for update;
  if not found then return 'not_found'; end if;
  if v_job.status <> 'uploaded' then return 'invalid_status'; end if;
  if v_job.deletion_started_at is not null then return 'deleting'; end if;
  if v_job.finalization_started_at is not null and v_job.finalization_started_at > now()-interval '10 minutes' then return 'already_finalizing'; end if;
  update public.document_jobs set finalization_started_at=now() where id=p_job_id and user_id=p_user_id;
  return 'acquired';
end;
$$;

create or replace function public.release_document_job_finalization_lock(p_job_id uuid,p_user_id uuid)
returns void language plpgsql security definer set search_path=public
as $$
begin
  if current_setting('request.jwt.claim.role',true) <> 'service_role' then raise exception 'server_only' using errcode='42501'; end if;
  update public.document_jobs set finalization_started_at=null where id=p_job_id and user_id=p_user_id;
end;
$$;
revoke all on function public.acquire_document_job_finalization_lock(uuid,uuid) from public,anon,authenticated;
revoke all on function public.release_document_job_finalization_lock(uuid,uuid) from public,anon,authenticated;
grant execute on function public.acquire_document_job_finalization_lock(uuid,uuid) to service_role;
grant execute on function public.release_document_job_finalization_lock(uuid,uuid) to service_role;
