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
