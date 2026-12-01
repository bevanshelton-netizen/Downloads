-- KORA LIVE schema 30: iKhokha ticket checkout and idempotent settlement accrual.
-- This adds a provider-specific completion path without enabling live payments.
-- Live checkout remains blocked by the runtime approval flags in the application.
drop function if exists public.reserve_ticket_order(uuid,integer);

create or replace function public.reserve_ticket_order(
  p_tier_id uuid,
  p_quantity integer,
  p_provider text default 'payfast'
) returns uuid
language plpgsql
security definer
set search_path=public
as $$
declare
  v_user uuid:=auth.uid();
  v_tier public.ticket_tiers%rowtype;
  v_event public.ticket_events%rowtype;
  v_order uuid;
  v_released integer;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_quantity<1 or p_quantity>10 then raise exception 'Quantity must be between 1 and 10'; end if;
  if p_provider not in ('payfast','ikhokha') then raise exception 'Unsupported ticket payment provider'; end if;

  select * into v_tier from public.ticket_tiers where id=p_tier_id for update;
  if v_tier.id is null or not v_tier.is_active then raise exception 'Ticket tier unavailable'; end if;
  select * into v_event from public.ticket_events where id=v_tier.event_id;
  if v_event.status<>'published' or not v_event.sales_enabled then raise exception 'Ticket sales are not open'; end if;

  with expired as (
    update public.ticket_orders
    set status='expired'
    where tier_id=p_tier_id and status='pending' and reservation_expires_at<now()
    returning quantity
  )
  select coalesce(sum(quantity),0)::integer into v_released from expired;
  if v_released>0 then
    update public.ticket_tiers
    set reserved_count=greatest(0,reserved_count-v_released)
    where id=p_tier_id returning * into v_tier;
  end if;
  if v_tier.capacity-v_tier.sold_count-v_tier.reserved_count<p_quantity then
    raise exception 'Not enough tickets remaining';
  end if;

  insert into public.ticket_orders(
    user_id,event_id,tier_id,quantity,unit_price,total_amount,currency,status,
    provider,reservation_expires_at
  ) values (
    v_user,v_event.id,v_tier.id,p_quantity,v_tier.price,v_tier.price*p_quantity,
    v_event.currency,'pending',p_provider,now()+interval '15 minutes'
  ) returning id into v_order;

  update public.ticket_tiers set reserved_count=reserved_count+p_quantity where id=p_tier_id;
  return v_order;
end;
$$;
revoke all on function public.reserve_ticket_order(uuid,integer,text) from public,anon;
grant execute on function public.reserve_ticket_order(uuid,integer,text) to authenticated;

create or replace function public.complete_ikhokha_ticket_order(
  p_order_id uuid,
  p_provider_payment_id text,
  p_amount numeric
) returns void
language plpgsql
security definer
set search_path=public
as $$
declare
  v_order public.ticket_orders%rowtype;
  v_event public.ticket_events%rowtype;
  v_rows integer;
  i integer;
  v_revenue uuid;
  v_owner uuid;
  v_wallet uuid;
  v_beneficiary_name text:='KORA Network';
  v_beneficiary_amount numeric;
  v_platform_amount numeric;
  v_available_at timestamptz;
begin
  if coalesce(p_provider_payment_id,'')='' then raise exception 'Provider payment ID required'; end if;
  select * into v_order from public.ticket_orders
  where id=p_order_id and provider='ikhokha' for update;
  if v_order.id is null then raise exception 'iKhokha ticket order not found'; end if;

  if v_order.status='complete' then
    if v_order.provider_payment_id=p_provider_payment_id then return; end if;
    raise exception 'Ticket order already completed by another payment';
  end if;
  if v_order.status<>'pending' then raise exception 'Ticket order is not pending'; end if;
  if abs(v_order.total_amount-p_amount)>0.01 then raise exception 'Ticket amount mismatch'; end if;
  if v_order.reservation_expires_at<now() then raise exception 'Ticket reservation expired'; end if;

  select * into v_event from public.ticket_events where id=v_order.event_id for update;
  if v_event.id is null then raise exception 'Ticket event not found'; end if;
  if v_event.artist_share_bps>0 then
    if v_event.creator_id is null then raise exception 'Ticket settlement beneficiary is not configured'; end if;
    select owner_id,name into v_owner,v_beneficiary_name from public.creators where id=v_event.creator_id;
    if v_owner is null then raise exception 'Ticket settlement beneficiary is unavailable'; end if;
    select id into v_wallet from public.wallets where owner_id=v_owner;
    if v_wallet is null then raise exception 'Ticket settlement wallet is unavailable'; end if;
  end if;

  update public.ticket_tiers
  set reserved_count=reserved_count-v_order.quantity,sold_count=sold_count+v_order.quantity
  where id=v_order.tier_id and reserved_count>=v_order.quantity;
  get diagnostics v_rows=row_count;
  if v_rows<>1 then raise exception 'Ticket inventory inconsistency'; end if;

  update public.ticket_orders
  set status='complete',provider_payment_id=p_provider_payment_id,completed_at=now()
  where id=v_order.id;
  for i in 1..v_order.quantity loop
    insert into public.event_tickets(order_id,user_id,event_id,tier_id)
    values(v_order.id,v_order.user_id,v_order.event_id,v_order.tier_id);
  end loop;

  insert into public.revenue_events(source_type,source_id,gross_amount,currency,cleared,cleared_at)
  values('ikhokha_ticket',p_provider_payment_id,p_amount,v_order.currency,true,now())
  on conflict(source_type,source_id) where source_id is not null do nothing;
  select id into v_revenue from public.revenue_events
  where source_type='ikhokha_ticket' and source_id=p_provider_payment_id;
  if v_revenue is null then raise exception 'Ticket revenue event unavailable'; end if;

  v_beneficiary_amount:=round(p_amount*v_event.artist_share_bps/10000.0,2);
  v_platform_amount:=p_amount-v_beneficiary_amount;
  v_available_at:=coalesce(v_event.ends_at,v_event.starts_at)
    +make_interval(hours=>v_event.settlement_hold_hours);

  insert into public.ticket_settlements(
    order_id,event_id,revenue_event_id,creator_id,owner_id,wallet_id,
    beneficiary_name,gross_amount,beneficiary_share_bps,beneficiary_amount,
    platform_amount,currency,available_at
  ) values (
    v_order.id,v_event.id,v_revenue,v_event.creator_id,v_owner,v_wallet,
    v_beneficiary_name,p_amount,v_event.artist_share_bps,v_beneficiary_amount,
    v_platform_amount,v_order.currency,v_available_at
  ) on conflict(order_id) do nothing;
end;
$$;
revoke all on function public.complete_ikhokha_ticket_order(uuid,text,numeric) from public,anon,authenticated;
grant execute on function public.complete_ikhokha_ticket_order(uuid,text,numeric) to service_role;

update public.platform_release_state
set schema_version=greatest(schema_version,30),updated_at=now()
where singleton=true;
