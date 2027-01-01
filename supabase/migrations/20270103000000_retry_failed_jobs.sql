-- Allow a fully failed AI batch to be retried without re-uploading files.
-- Keeps extracted page text intact and resets only AI processing state.
-- Adds a reservation attempt counter so retry ledger entries never collide with
-- the first attempt's idempotency keys.
alter table public.document_jobs
  add column if not exists reservation_attempt integer not null default 0;

create or replace function public.reset_failed_document_job(p_job_id uuid, p_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.document_jobs%rowtype;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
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
  if v_job.deletion_started_at is not null then
    raise exception 'document_job_deletion_in_progress' using errcode = '22023';
  end if;
  if v_job.status <> 'failed' then
    raise exception 'job_not_retryable' using errcode = '22023';
  end if;

  update public.document_files
  set status = 'uploaded',
      ai_processing_started_at = null,
      completed_at = null
  where job_id = v_job.id and user_id = p_user_id;

  update public.document_pages p
  set ai_status = 'pending',
      ai_attempts = 0,
      ai_error_code = null,
      ai_processing_started_at = null,
      ai_processed_at = null
  from public.document_files f
  where p.file_id = f.id and f.job_id = v_job.id and f.user_id = p_user_id;

  update public.document_jobs
  set status = 'uploaded',
      reserved_credits = 0,
      charged_credits = 0,
      refunded_credits = 0,
      free_pages_reserved = 0,
      free_pages_charged = 0,
      processed_pages = 0,
      failed_pages = 0,
      error_code = null,
      error_message = null,
      completed_at = null,
      started_at = null,
      finalization_started_at = null
  where id = v_job.id;

  return 'uploaded';
end;
$$;

revoke all on function public.reset_failed_document_job(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reset_failed_document_job(uuid, uuid) to service_role;

-- Same as 20270102000000_daily_free_ai_pages.sql, plus attempt-scoped ledger keys.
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
  v_paid_amount integer;
  v_free_pages integer;
  v_free_used integer;
  v_file_count integer;
  v_page_total integer;
  v_page_rows integer;
  v_ready_pages integer;
  v_attempt integer;
  v_day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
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

  if v_job.deletion_started_at is not null then
    raise exception 'document_job_deletion_in_progress' using errcode = '22023';
  end if;
  if v_job.finalization_started_at is not null then
    raise exception 'document_job_finalization_in_progress' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.document_files f
    where f.job_id = v_job.id and f.user_id = p_user_id
      and f.ocr_processing_started_at > now() - interval '10 minutes'
  ) then
    raise exception 'document_text_processing_in_progress' using errcode = '22023';
  end if;

  if v_job.status in ('queued', 'processing', 'completed', 'partially_completed') then
    select balance into v_balance from public.credit_accounts where user_id = p_user_id;
    return query select v_job.id, v_job.status, v_job.reserved_credits, coalesce(v_balance, 0);
    return;
  end if;
  if v_job.status <> 'uploaded' then
    raise exception 'job_not_reservable' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(f.page_count), 0)
  into v_file_count, v_page_total
  from public.document_files f
  where f.job_id = v_job.id and f.user_id = p_user_id and f.status = 'uploaded';

  select count(*),
         count(*) filter (where p.status = 'completed' and nullif(btrim(p.extracted_text), '') is not null)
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

  insert into public.credit_accounts(user_id, balance)
  values (p_user_id, 0)
  on conflict (user_id) do nothing;

  select balance into v_balance
  from public.credit_accounts
  where user_id = p_user_id
  for update;

  select greatest(0, -coalesce(sum(l.amount), 0))::integer
  into v_free_used
  from public.credit_ledger l
  left join public.document_jobs j
    on j.id = l.reference_id and l.reference_type = 'document_job'
  where l.user_id = p_user_id
    and (
      (l.event_type = 'free_trial_reservation' and l.created_at >= v_day_start)
      or (l.event_type = 'free_trial_refund' and j.started_at >= v_day_start)
    );

  v_amount := v_job.estimated_credits;
  v_free_pages := least(v_amount, greatest(0, 10 - coalesce(v_free_used, 0)));
  v_paid_amount := v_amount - v_free_pages;

  if v_balance < v_paid_amount then
    raise exception 'insufficient_credits' using errcode = 'P0001';
  end if;

  v_attempt := coalesce(v_job.reservation_attempt, 0) + 1;

  if v_paid_amount > 0 then
    update public.credit_accounts
    set balance = balance - v_paid_amount, updated_at = now()
    where user_id = p_user_id
    returning balance into v_balance;

    insert into public.credit_ledger(
      user_id, event_type, amount, balance_after, reference_type, reference_id, idempotency_key, metadata
    ) values (
      p_user_id, 'reservation', -v_paid_amount, v_balance, 'document_job', v_job.id,
      'reserve:' || v_job.id::text || ':' || v_attempt::text,
      jsonb_build_object('pages', v_paid_amount, 'billing_stage', 'ai_extraction', 'attempt', v_attempt)
    );
  end if;

  if v_free_pages > 0 then
    insert into public.credit_ledger(
      user_id, event_type, amount, balance_after, reference_type, reference_id, idempotency_key, metadata
    ) values (
      p_user_id, 'free_trial_reservation', -v_free_pages, v_balance, 'document_job', v_job.id,
      'free-reserve:' || v_job.id::text || ':' || v_attempt::text,
      jsonb_build_object(
        'free_page_allowance', 10,
        'allowance_period', 'day',
        'quota_date_utc', to_char(now() at time zone 'utc', 'YYYY-MM-DD'),
        'pages', v_free_pages,
        'attempt', v_attempt
      )
    );
  end if;

  update public.document_jobs
  set status = 'queued',
      reserved_credits = v_paid_amount,
      free_pages_reserved = v_free_pages,
      free_pages_charged = 0,
      reservation_attempt = v_attempt,
      started_at = coalesce(started_at, now())
  where id = v_job.id;

  update public.document_files f
  set status = 'queued'
  where f.job_id = v_job.id and f.user_id = p_user_id;

  update public.document_pages p
  set ai_status = 'queued', ai_error_code = null, ai_processing_started_at = null, ai_processed_at = null
  from public.document_files f
  where p.file_id = f.id and f.job_id = v_job.id and f.user_id = p_user_id;

  return query select v_job.id, 'queued'::text, v_paid_amount, v_balance;
end;
$$;

-- Same as 20261217120000_free_two_ai_pages_per_user.sql, plus attempt-scoped refund keys.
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
  v_free_refund integer;
  v_free_charged integer;
  v_paid_charged integer;
  v_balance integer;
  v_completed_pages integer;
  v_attempt integer;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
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

  select count(*) into v_completed_pages
  from public.document_pages p
  join public.document_files f on f.id = p.file_id
  where f.job_id = v_job.id and p.ai_status = 'completed';

  if p_charged_credits < 0 or p_charged_credits <> v_completed_pages then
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

  v_free_charged := least(v_job.free_pages_reserved, v_completed_pages);
  v_paid_charged := greatest(0, v_completed_pages - v_free_charged);
  if v_paid_charged > v_job.reserved_credits then
    raise exception 'invalid_paid_charge_amount' using errcode = '22023';
  end if;

  update public.document_pages
  set ai_status = 'failed',
      ai_error_code = coalesce(ai_error_code,p_error_code,'processing_incomplete'),
      ai_processed_at = coalesce(ai_processed_at,now())
  where file_id in (select id from public.document_files where job_id = v_job.id)
    and ai_status in ('pending','queued','processing');

  v_attempt := coalesce(v_job.reservation_attempt, 0);

  v_refund := v_job.reserved_credits - v_paid_charged;
  if v_refund > 0 then
    update public.credit_accounts
    set balance = balance + v_refund, updated_at = now()
    where user_id = v_job.user_id
    returning balance into v_balance;

    insert into public.credit_ledger(
      user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata
    ) values (
      v_job.user_id,'refund',v_refund,v_balance,'document_job',v_job.id,
      'settle-refund:' || v_job.id::text || ':' || v_attempt::text,
      jsonb_build_object('reserved',v_job.reserved_credits,'charged',v_paid_charged,'completed_pages',v_completed_pages,'attempt',v_attempt)
    );
  end if;

  v_free_refund := v_job.free_pages_reserved - v_free_charged;
  if v_free_refund > 0 then
    select balance into v_balance from public.credit_accounts where user_id = v_job.user_id;
    insert into public.credit_ledger(
      user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata
    ) values (
      v_job.user_id,'free_trial_refund',v_free_refund,coalesce(v_balance,0),'document_job',v_job.id,
      'free-refund:' || v_job.id::text || ':' || v_attempt::text,
      jsonb_build_object('reserved_free_pages',v_job.free_pages_reserved,'used_free_pages',v_free_charged,'attempt',v_attempt)
    );
  end if;

  update public.document_jobs
  set status = p_status,
      processed_pages = v_completed_pages,
      failed_pages = greatest(v_job.total_pages - v_completed_pages,0),
      charged_credits = v_paid_charged,
      refunded_credits = v_refund,
      free_pages_charged = v_free_charged,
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
