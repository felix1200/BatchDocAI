-- Increase the one-time free AI extraction allowance from 2 to 10 successful pages per account.
-- Existing usage remains in the credit ledger and is preserved; no existing account receives a reset.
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

  if v_job.status in ('queued','processing','completed','partially_completed') then
    select balance into v_balance from public.credit_accounts where user_id = p_user_id;
    return query select v_job.id, v_job.status, v_job.reserved_credits, coalesce(v_balance,0);
    return;
  end if;
  if v_job.status <> 'uploaded' then
    raise exception 'job_not_reservable' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(f.page_count),0)
  into v_file_count, v_page_total
  from public.document_files f
  where f.job_id = v_job.id and f.user_id = p_user_id and f.status = 'uploaded';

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

  select balance into v_balance
  from public.credit_accounts
  where user_id = p_user_id
  for update;
  if not found then
    raise exception 'credit_account_not_found' using errcode = 'P0002';
  end if;

  -- Locking the account row above serializes concurrent reservations for this user.
  select greatest(0, -coalesce(sum(amount),0))::integer
  into v_free_used
  from public.credit_ledger
  where user_id = p_user_id
    and event_type in ('free_trial_reservation','free_trial_refund');

  v_amount := v_job.estimated_credits;
  v_free_pages := least(v_amount, greatest(0, 10 - coalesce(v_free_used,0)));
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
      user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata
    ) values (
      p_user_id,'reservation',-v_paid_amount,v_balance,'document_job',v_job.id,
      'reserve:' || v_job.id::text,
      jsonb_build_object('pages',v_paid_amount,'billing_stage','ai_extraction')
    );
  end if;

  if v_free_pages > 0 then
    insert into public.credit_ledger(
      user_id,event_type,amount,balance_after,reference_type,reference_id,idempotency_key,metadata
    ) values (
      p_user_id,'free_trial_reservation',-v_free_pages,v_balance,'document_job',v_job.id,
      'free-reserve:' || v_job.id::text,
      jsonb_build_object('free_page_allowance',10,'pages',v_free_pages)
    );
  end if;

  update public.document_jobs
  set status = 'queued',
      reserved_credits = v_paid_amount,
      free_pages_reserved = v_free_pages,
      free_pages_charged = 0,
      started_at = coalesce(started_at,now())
  where id = v_job.id;

  update public.document_files f
  set status = 'queued'
  where f.job_id = v_job.id and f.user_id = p_user_id;

  update public.document_pages p
  set ai_status = 'queued', ai_error_code = null, ai_processing_started_at = null, ai_processed_at = null
  from public.document_files f
  where p.file_id = f.id and f.job_id = v_job.id and f.user_id = p_user_id;

  return query select v_job.id,'queued'::text,v_paid_amount,v_balance;
end;
$$;

