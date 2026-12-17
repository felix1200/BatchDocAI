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
