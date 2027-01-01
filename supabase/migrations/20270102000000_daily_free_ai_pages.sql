-- Change the free AI extraction allowance from a one-time 10 pages per account
-- to up to 10 successfully AI-processed pages per UTC calendar day.
-- The allowance resets automatically at 00:00 UTC; unused pages do not roll over.
-- Paid processing/credits remain unchanged and are still controlled by
-- BATCHDOC_PAID_LAUNCH_ENABLED / the Waffo integration.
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

  -- Locking the credit account row serializes concurrent reservations for this user.
  -- Only today's UTC-day reservations count, minus refunds for jobs reserved today.
  -- Refunds for jobs reserved on an earlier day must not create extra quota today.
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

  if v_paid_amount > 0 then
    update public.credit_accounts
    set balance = balance - v_paid_amount, updated_at = now()
    where user_id = p_user_id
    returning balance into v_balance;

    insert into public.credit_ledger(
      user_id, event_type, amount, balance_after, reference_type, reference_id, idempotency_key, metadata
    ) values (
      p_user_id, 'reservation', -v_paid_amount, v_balance, 'document_job', v_job.id,
      'reserve:' || v_job.id::text,
      jsonb_build_object('pages', v_paid_amount, 'billing_stage', 'ai_extraction')
    );
  end if;

  if v_free_pages > 0 then
    insert into public.credit_ledger(
      user_id, event_type, amount, balance_after, reference_type, reference_id, idempotency_key, metadata
    ) values (
      p_user_id, 'free_trial_reservation', -v_free_pages, v_balance, 'document_job', v_job.id,
      'free-reserve:' || v_job.id::text,
      jsonb_build_object(
        'free_page_allowance', 10,
        'allowance_period', 'day',
        'quota_date_utc', to_char(now() at time zone 'utc', 'YYYY-MM-DD'),
        'pages', v_free_pages
      )
    );
  end if;

  update public.document_jobs
  set status = 'queued',
      reserved_credits = v_paid_amount,
      free_pages_reserved = v_free_pages,
      free_pages_charged = 0,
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

revoke all on function public.reserve_document_job_credits(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_document_job_credits(uuid, uuid) to service_role;
