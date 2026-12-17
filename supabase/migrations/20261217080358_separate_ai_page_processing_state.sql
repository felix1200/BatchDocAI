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
