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
