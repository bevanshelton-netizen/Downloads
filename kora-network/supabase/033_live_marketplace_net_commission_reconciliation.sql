-- KORA LIVE schema 33: evidence-backed net commission reconciliation for partner marketplace sales.
alter table public.live_marketplace_sales
  add column if not exists chargebacks numeric(14,2) not null default 0 check(chargebacks>=0),
  add column if not exists financials_reconciled boolean not null default false,
  add column if not exists reconciled_by uuid references public.profiles(id) on delete restrict,
  add column if not exists reconciled_at timestamptz,
  add column if not exists reconciliation_reference text,
  add column if not exists revenue_event_id uuid references public.revenue_events(id) on delete restrict;

-- Commission is zero until a provider-cleared receipt and its deductions are reconciled.
alter table public.live_marketplace_sales
  drop column if exists commissionable_amount,
  drop column if exists kora_commission,
  drop column if exists partner_net;
alter table public.live_marketplace_sales
  add column commissionable_amount numeric(14,2)
    generated always as (
      case when financials_reconciled then
        greatest(gross_collected-taxes-refunds-chargebacks-processing_cost,0)
      else 0 end
    ) stored,
  add column kora_commission numeric(14,2)
    generated always as (
      case when financials_reconciled then
        round(greatest(gross_collected-taxes-refunds-chargebacks-processing_cost,0)*commission_bps/10000,2)
      else 0 end
    ) stored,
  add column partner_net numeric(14,2)
    generated always as (
      case when financials_reconciled then
        greatest(gross_collected-taxes-refunds-chargebacks-processing_cost,0)
        -round(greatest(gross_collected-taxes-refunds-chargebacks-processing_cost,0)*commission_bps/10000,2)
      else 0 end
    ) stored;

alter table public.live_marketplace_sales
  drop constraint if exists live_marketplace_sales_reconciliation_amounts_check,
  drop constraint if exists live_marketplace_sales_reconciliation_attestation_check;
alter table public.live_marketplace_sales
  add constraint live_marketplace_sales_reconciliation_amounts_check
    check(not financials_reconciled or
      abs(gross_collected-(taxes+refunds+chargebacks+processing_cost+commissionable_amount))<=0.01),
  add constraint live_marketplace_sales_reconciliation_attestation_check
    check(
      (financials_reconciled=true and revenue_event_id is not null and reconciled_by is not null
        and reconciled_at is not null
        and pg_catalog.char_length(pg_catalog.btrim(reconciliation_reference)) between 4 and 512)
      or
      (financials_reconciled=false and reconciled_by is null and reconciled_at is null
        and reconciliation_reference is null and revenue_event_id is null)
    );

update public.live_marketplace_sales
set settlement_status='held'
where financials_reconciled=false and settlement_status in ('due','processing');

create unique index if not exists live_marketplace_sales_revenue_event_unique
  on public.live_marketplace_sales(revenue_event_id) where revenue_event_id is not null;

create table if not exists public.live_marketplace_sale_reconciliation_audit (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null unique references public.live_marketplace_sales(id) on delete restrict,
  revenue_event_id uuid not null references public.revenue_events(id) on delete restrict,
  agreement_id uuid not null references public.live_partner_agreements(id) on delete restrict,
  reconciled_by uuid not null references public.profiles(id) on delete restrict,
  gross_collected numeric(14,2) not null check(gross_collected>=0),
  taxes numeric(14,2) not null check(taxes>=0),
  refunds numeric(14,2) not null check(refunds>=0),
  chargebacks numeric(14,2) not null check(chargebacks>=0),
  processing_cost numeric(14,2) not null check(processing_cost>=0),
  commissionable_net numeric(14,2) not null check(commissionable_net>=0),
  commission_bps integer not null check(commission_bps between 0 and 10000),
  kora_commission numeric(14,2) not null check(kora_commission>=0),
  partner_net numeric(14,2) not null check(partner_net>=0),
  reconciliation_reference text not null check(pg_catalog.char_length(pg_catalog.btrim(reconciliation_reference)) between 4 and 512),
  evidence_review_attested boolean not null check(evidence_review_attested=true),
  recorded_at timestamptz not null default now(),
  check(abs(gross_collected-(taxes+refunds+chargebacks+processing_cost+commissionable_net))<=0.01),
  check(abs(commissionable_net-(kora_commission+partner_net))<=0.01)
);
alter table public.live_marketplace_sale_reconciliation_audit enable row level security;
revoke all on public.live_marketplace_sale_reconciliation_audit from public,anon,authenticated;
grant all on public.live_marketplace_sale_reconciliation_audit to service_role;

create or replace function public.prevent_live_marketplace_sale_audit_mutation()
returns trigger
language plpgsql
set search_path=pg_catalog
as $$
begin
  raise exception 'KORA marketplace sale reconciliation audit records are immutable';
end;
$$;
revoke all on function public.prevent_live_marketplace_sale_audit_mutation() from public,anon,authenticated;
drop trigger if exists live_marketplace_sale_reconciliation_audit_immutable on public.live_marketplace_sale_reconciliation_audit;
create trigger live_marketplace_sale_reconciliation_audit_immutable
before update or delete on public.live_marketplace_sale_reconciliation_audit
for each row execute function public.prevent_live_marketplace_sale_audit_mutation();

create or replace function public.guard_live_marketplace_sale_reconciliation()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  if tg_op='INSERT' then
    new.taxes:=0;
    new.refunds:=0;
    new.chargebacks:=0;
    new.processing_cost:=0;
    new.settlement_status:='not_due';
    new.financials_reconciled:=false;
    new.reconciled_by:=null;
    new.reconciled_at:=null;
    new.reconciliation_reference:=null;
    new.revenue_event_id:=null;
    if new.settlement_status in ('due','processing','settled') then
      raise exception 'Marketplace sale cannot settle before financial reconciliation';
    end if;
  elsif tg_op='UPDATE' then
    if old.financials_reconciled=false and new.financials_reconciled=true
       and pg_catalog.current_setting('kora.allow_marketplace_sale_reconcile',true) is distinct from 'true' then
      raise exception 'Use the controlled marketplace sale reconciliation RPC';
    end if;
    if old.financials_reconciled=true and new.financials_reconciled is distinct from true then
      raise exception 'Reconciled marketplace sale cannot be reopened';
    end if;
    if old.financials_reconciled=true and (
      new.gross_collected is distinct from old.gross_collected
      or new.taxes is distinct from old.taxes
      or new.refunds is distinct from old.refunds
      or new.chargebacks is distinct from old.chargebacks
      or new.processing_cost is distinct from old.processing_cost
      or new.commission_bps is distinct from old.commission_bps
      or new.revenue_event_id is distinct from old.revenue_event_id
      or new.partner_page_id is distinct from old.partner_page_id
      or new.agreement_id is distinct from old.agreement_id
      or new.sale_category is distinct from old.sale_category
      or new.currency is distinct from old.currency
      or new.external_order_ref is distinct from old.external_order_ref
      or new.occurred_at is distinct from old.occurred_at
      or new.reconciled_by is distinct from old.reconciled_by
      or new.reconciled_at is distinct from old.reconciled_at
      or new.reconciliation_reference is distinct from old.reconciliation_reference
    ) then
      raise exception 'Reconciled marketplace sale financials are immutable';
    end if;
    if new.settlement_status in ('due','processing','settled') and new.financials_reconciled is not true then
      raise exception 'Marketplace sale cannot settle before financial reconciliation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_live_marketplace_sale_reconciliation() from public,anon,authenticated;
drop trigger if exists live_marketplace_sale_reconciliation_guard on public.live_marketplace_sales;
create trigger live_marketplace_sale_reconciliation_guard
before insert or update on public.live_marketplace_sales
for each row execute function public.guard_live_marketplace_sale_reconciliation();

drop function if exists public.reconcile_live_marketplace_sale_financials(uuid,numeric,numeric,numeric,text,uuid,boolean);
create or replace function public.reconcile_live_marketplace_sale_financials(
  p_sale_id uuid,
  p_taxes numeric,
  p_refunds numeric,
  p_chargebacks numeric,
  p_processing_cost numeric,
  p_revenue_event_id uuid,
  p_reconciliation_reference text,
  p_reconciled_by uuid,
  p_evidence_review_attested boolean
) returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_sale public.live_marketplace_sales%rowtype;
  v_agreement public.live_partner_agreements%rowtype;
  v_page public.live_partner_pages%rowtype;
  v_revenue public.revenue_events%rowtype;
  v_net numeric(14,2);
  v_commission numeric(14,2);
  v_partner_net numeric(14,2);
begin
  if p_taxes is null or p_refunds is null or p_chargebacks is null or p_processing_cost is null
     or p_taxes<0 or p_refunds<0 or p_chargebacks<0 or p_processing_cost<0 then
    raise exception 'Taxes, refunds, chargebacks and processing costs must be non-negative';
  end if;
  if p_reconciliation_reference is null
     or pg_catalog.char_length(pg_catalog.btrim(p_reconciliation_reference)) not between 4 and 512 then
    raise exception 'A private provider settlement statement reference is required';
  end if;
  if p_evidence_review_attested is distinct from true then
    raise exception 'Administrator must attest that the settlement evidence was inspected';
  end if;
  if not exists(select 1 from public.profiles where id=p_reconciled_by and role='admin') then
    raise exception 'An administrator must perform marketplace sale reconciliation';
  end if;

  select * into v_sale from public.live_marketplace_sales where id=p_sale_id for update;
  if v_sale.id is null then raise exception 'Marketplace sale not found'; end if;
  if v_sale.financials_reconciled then
    if v_sale.taxes=p_taxes and v_sale.refunds=p_refunds
       and v_sale.chargebacks=p_chargebacks and v_sale.processing_cost=p_processing_cost
       and v_sale.revenue_event_id=p_revenue_event_id
       and v_sale.reconciliation_reference=pg_catalog.btrim(p_reconciliation_reference) then
      return v_sale.id;
    end if;
    raise exception 'Marketplace sale has already been reconciled with different values';
  end if;
  if v_sale.payment_status not in ('collected','partially_refunded','refunded') then
    raise exception 'Marketplace sale must have provider-confirmed collection status before reconciliation';
  end if;
  if v_sale.agreement_id is null then raise exception 'A signed marketplace agreement is required'; end if;

  select * into v_agreement from public.live_partner_agreements
  where id=v_sale.agreement_id and partner_page_id=v_sale.partner_page_id
    and agreement_type='standard_marketplace'
    and status in ('active','expired')
    and signed_at is not null and signed_document_ref is not null
    and signed_at<=v_sale.occurred_at
    and (starts_at is null or starts_at<=v_sale.occurred_at)
    and (ends_at is null or ends_at>v_sale.occurred_at);
  if v_agreement.id is null then raise exception 'A valid signed standard marketplace agreement at sale time is required'; end if;

  select * into v_page from public.live_partner_pages
  where id=v_sale.partner_page_id and status='published' and published_at is not null
    and published_at<=v_sale.occurred_at;
  if v_page.id is null then raise exception 'Partner page must have been published when the sale occurred'; end if;

  select * into v_revenue from public.revenue_events where id=p_revenue_event_id;
  if v_revenue.id is null or v_revenue.cleared is not true then
    raise exception 'A cleared provider revenue event is required';
  end if;
  if abs(v_revenue.gross_amount-v_sale.gross_collected)>0.01
     or v_revenue.currency<>v_sale.currency then
    raise exception 'Provider revenue event does not match marketplace sale gross or currency';
  end if;
  if p_taxes+p_refunds+p_chargebacks+p_processing_cost>v_sale.gross_collected+0.01 then
    raise exception 'Reconciled deductions exceed the gross receipt';
  end if;

  v_net:=greatest(round(v_sale.gross_collected-p_taxes-p_refunds-p_chargebacks-p_processing_cost,2),0);
  v_commission:=round(v_net*v_agreement.commission_bps/10000.0,2);
  v_partner_net:=v_net-v_commission;

  perform pg_catalog.set_config('kora.allow_marketplace_sale_reconcile','true',true);
  update public.live_marketplace_sales
  set taxes=p_taxes,
      refunds=p_refunds,
      chargebacks=p_chargebacks,
      processing_cost=p_processing_cost,
      commission_bps=v_agreement.commission_bps,
      revenue_event_id=p_revenue_event_id,
      financials_reconciled=true,
      reconciled_by=p_reconciled_by,
      reconciled_at=pg_catalog.now(),
      reconciliation_reference=pg_catalog.btrim(p_reconciliation_reference),
      settlement_status=case when v_net>0 then 'due' else 'not_due' end
  where id=v_sale.id;

  insert into public.live_marketplace_sale_reconciliation_audit(
    sale_id,revenue_event_id,agreement_id,reconciled_by,gross_collected,
    taxes,refunds,chargebacks,processing_cost,commissionable_net,
    commission_bps,kora_commission,partner_net,reconciliation_reference,
    evidence_review_attested
  ) values (
    v_sale.id,p_revenue_event_id,v_agreement.id,p_reconciled_by,v_sale.gross_collected,
    p_taxes,p_refunds,p_chargebacks,p_processing_cost,v_net,
    v_agreement.commission_bps,v_commission,v_partner_net,
    pg_catalog.btrim(p_reconciliation_reference),true
  );
  return v_sale.id;
end;
$$;
revoke all on function public.reconcile_live_marketplace_sale_financials(uuid,numeric,numeric,numeric,numeric,uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.reconcile_live_marketplace_sale_financials(uuid,numeric,numeric,numeric,numeric,uuid,text,uuid,boolean) to service_role;

update public.platform_release_state
set schema_version=greatest(schema_version,33),updated_at=now()
where singleton=true;
