-- KORA LIVE schema 31: net-based ticket settlement with evidence-backed reconciliation.
-- Ticket receipts remain held until tax, refund and processing-cost figures are reconciled.
alter table public.ticket_settlements
  add column if not exists gross_collected_amount numeric(14,2) not null default 0 check(gross_collected_amount>=0),
  add column if not exists tax_amount numeric(14,2) not null default 0 check(tax_amount>=0),
  add column if not exists refund_amount numeric(14,2) not null default 0 check(refund_amount>=0),
  add column if not exists chargeback_amount numeric(14,2) not null default 0 check(chargeback_amount>=0),
  add column if not exists processing_cost numeric(14,2) not null default 0 check(processing_cost>=0),
  add column if not exists financials_reconciled boolean not null default false,
  add column if not exists reconciled_by uuid references public.profiles(id) on delete restrict,
  add column if not exists reconciled_at timestamptz,
  add column if not exists reconciliation_reference text;

update public.ticket_settlements
set gross_collected_amount=gross_amount
where gross_collected_amount=0 and gross_amount>0;

-- Replace the old requirement that an unreconciled zero beneficiary must have no wallet.
do $$
declare c record;
begin
  for c in
    select conname
    from pg_catalog.pg_constraint
    where conrelid='public.ticket_settlements'::regclass
      and contype='c'
      and pg_catalog.pg_get_constraintdef(oid) like '%beneficiary_amount%'
      and pg_catalog.pg_get_constraintdef(oid) like '%owner_id%'
      and pg_catalog.pg_get_constraintdef(oid) like '%wallet_id%'
  loop
    execute pg_catalog.format('alter table public.ticket_settlements drop constraint %I',c.conname);
  end loop;
end
$$;

alter table public.ticket_settlements
  drop constraint if exists ticket_settlements_reconciled_gross_check,
  drop constraint if exists ticket_settlements_reconciled_beneficiary_check,
  drop constraint if exists ticket_settlements_reconciliation_attestation_check;

alter table public.ticket_settlements
  add constraint ticket_settlements_reconciled_gross_check
  check(not financials_reconciled or abs(gross_collected_amount-(gross_amount+tax_amount+refund_amount+chargeback_amount+processing_cost))<=0.01),
  add constraint ticket_settlements_reconciled_beneficiary_check
  check(not financials_reconciled or (beneficiary_amount=0 and owner_id is null and wallet_id is null) or (beneficiary_amount>0 and owner_id is not null and wallet_id is not null)),
  add constraint ticket_settlements_reconciliation_attestation_check
  check(
    (financials_reconciled=true and reconciled_by is not null and reconciled_at is not null
      and pg_catalog.char_length(pg_catalog.btrim(reconciliation_reference)) between 4 and 512)
    or
    (financials_reconciled=false and reconciled_by is null and reconciled_at is null and reconciliation_reference is null)
  );

create table if not exists public.ticket_settlement_reconciliation_audit (
  id uuid primary key default gen_random_uuid(),
  settlement_id uuid not null unique references public.ticket_settlements(id) on delete restrict,
  revenue_event_id uuid not null references public.revenue_events(id) on delete restrict,
  reconciled_by uuid not null references public.profiles(id) on delete restrict,
  gross_collected_amount numeric(14,2) not null check(gross_collected_amount>=0),
  tax_amount numeric(14,2) not null check(tax_amount>=0),
  refund_amount numeric(14,2) not null check(refund_amount>=0),
  chargeback_amount numeric(14,2) not null check(chargeback_amount>=0),
  processing_cost numeric(14,2) not null check(processing_cost>=0),
  commissionable_net numeric(14,2) not null check(commissionable_net>=0),
  beneficiary_share_bps integer not null check(beneficiary_share_bps between 0 and 9000),
  beneficiary_amount numeric(14,2) not null check(beneficiary_amount>=0),
  platform_amount numeric(14,2) not null check(platform_amount>=0),
  reconciliation_reference text not null check(pg_catalog.char_length(pg_catalog.btrim(reconciliation_reference)) between 4 and 512),
  evidence_review_attested boolean not null check(evidence_review_attested=true),
  recorded_at timestamptz not null default now(),
  check(abs(gross_collected_amount-(tax_amount+refund_amount+chargeback_amount+processing_cost+commissionable_net))<=0.01),
  check(abs(commissionable_net-(beneficiary_amount+platform_amount))<=0.01)
);
alter table public.ticket_settlement_reconciliation_audit enable row level security;
revoke all on public.ticket_settlement_reconciliation_audit from public,anon,authenticated;
grant all on public.ticket_settlement_reconciliation_audit to service_role;

create or replace function public.prevent_ticket_settlement_audit_mutation()
returns trigger
language plpgsql
set search_path=pg_catalog
as $$
begin
  raise exception 'Ticket settlement reconciliation audit records are immutable';
end;
$$;
revoke all on function public.prevent_ticket_settlement_audit_mutation() from public,anon,authenticated;
drop trigger if exists ticket_settlement_reconciliation_audit_immutable on public.ticket_settlement_reconciliation_audit;
create trigger ticket_settlement_reconciliation_audit_immutable
before update or delete on public.ticket_settlement_reconciliation_audit
for each row execute function public.prevent_ticket_settlement_audit_mutation();

create or replace function public.guard_ticket_settlement_reconciliation()
returns trigger
language plpgsql
set search_path=''
as $$
begin
  if tg_op='INSERT' then
    -- Existing payment-completion functions supply provisional gross splits.
    -- Convert those into held gross receipts; only the reconciliation RPC may
    -- calculate the partner/platform split from verified net receipts.
    if new.gross_collected_amount=0 then new.gross_collected_amount:=new.gross_amount; end if;
    new.tax_amount:=0;
    new.refund_amount:=0;
    new.chargeback_amount:=0;
    new.processing_cost:=0;
    new.gross_amount:=0;
    new.beneficiary_amount:=0;
    new.platform_amount:=0;
    new.financials_reconciled:=false;
    new.reconciled_by:=null;
    new.reconciled_at:=null;
    new.reconciliation_reference:=null;
  elsif tg_op='UPDATE' then
    if old.financials_reconciled=false and new.financials_reconciled=true
       and pg_catalog.current_setting('kora.allow_ticket_settlement_reconcile',true) is distinct from 'true' then
      raise exception 'Use the controlled ticket settlement reconciliation RPC';
    end if;
    if old.financials_reconciled=true and new.financials_reconciled is distinct from true then
      raise exception 'Reconciled ticket settlement cannot be reopened';
    end if;
    if old.financials_reconciled=true and (
      new.gross_collected_amount is distinct from old.gross_collected_amount
      or new.gross_amount is distinct from old.gross_amount
      or new.tax_amount is distinct from old.tax_amount
      or new.refund_amount is distinct from old.refund_amount
      or new.chargeback_amount is distinct from old.chargeback_amount
      or new.processing_cost is distinct from old.processing_cost
      or new.beneficiary_amount is distinct from old.beneficiary_amount
      or new.platform_amount is distinct from old.platform_amount
      or new.reconciled_by is distinct from old.reconciled_by
      or new.reconciled_at is distinct from old.reconciled_at
      or new.reconciliation_reference is distinct from old.reconciliation_reference
      or new.owner_id is distinct from old.owner_id
      or new.wallet_id is distinct from old.wallet_id
      or new.beneficiary_share_bps is distinct from old.beneficiary_share_bps
      or new.beneficiary_name is distinct from old.beneficiary_name
      or new.revenue_event_id is distinct from old.revenue_event_id
      or new.event_id is distinct from old.event_id
      or new.order_id is distinct from old.order_id
      or new.currency is distinct from old.currency
    ) then
      raise exception 'Reconciled ticket settlement financials are immutable';
    end if;
    if new.status='released' and old.status='pending' and old.financials_reconciled is not true then
      raise exception 'Ticket settlement cannot release before verified net reconciliation';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_ticket_settlement_reconciliation() from public,anon,authenticated;
drop trigger if exists ticket_settlement_reconciliation_guard on public.ticket_settlements;
create trigger ticket_settlement_reconciliation_guard
before insert or update on public.ticket_settlements
for each row execute function public.guard_ticket_settlement_reconciliation();

drop function if exists public.reconcile_ticket_settlement_financials(uuid,numeric,numeric,numeric,text,uuid,boolean);

create or replace function public.reconcile_ticket_settlement_financials(
  p_settlement_id uuid,
  p_tax_amount numeric,
  p_refund_amount numeric,
  p_chargeback_amount numeric,
  p_processing_cost numeric,
  p_reconciliation_reference text,
  p_reconciled_by uuid,
  p_evidence_review_attested boolean
) returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_settlement public.ticket_settlements%rowtype;
  v_revenue public.revenue_events%rowtype;
  v_net numeric(14,2);
  v_beneficiary numeric(14,2);
  v_platform numeric(14,2);
begin
  if p_tax_amount is null or p_refund_amount is null or p_chargeback_amount is null or p_processing_cost is null
     or p_tax_amount<0 or p_refund_amount<0 or p_chargeback_amount<0 or p_processing_cost<0 then
    raise exception 'Tax, refund and processing-cost values must be non-negative';
  end if;
  if p_reconciliation_reference is null
     or pg_catalog.char_length(pg_catalog.btrim(p_reconciliation_reference)) not between 4 and 512 then
    raise exception 'A private provider settlement statement reference is required';
  end if;
  if p_evidence_review_attested is distinct from true then
    raise exception 'Administrator must attest that the settlement evidence was inspected';
  end if;
  if not exists(select 1 from public.profiles where id=p_reconciled_by and role='admin') then
    raise exception 'An administrator must perform ticket financial reconciliation';
  end if;

  select * into v_settlement
  from public.ticket_settlements
  where id=p_settlement_id
  for update;
  if v_settlement.id is null then raise exception 'Ticket settlement not found'; end if;
  if v_settlement.status<>'pending' then raise exception 'Only pending ticket settlements can be reconciled'; end if;
  if v_settlement.financials_reconciled then
    if v_settlement.tax_amount=p_tax_amount
       and v_settlement.refund_amount=p_refund_amount
       and v_settlement.chargeback_amount=p_chargeback_amount
       and v_settlement.processing_cost=p_processing_cost
       and v_settlement.reconciliation_reference=pg_catalog.btrim(p_reconciliation_reference) then
      return v_settlement.id;
    end if;
    raise exception 'Ticket settlement has already been reconciled with different values';
  end if;

  select * into v_revenue from public.revenue_events where id=v_settlement.revenue_event_id;
  if v_revenue.id is null or v_revenue.cleared is not true then
    raise exception 'A cleared provider revenue event is required before settlement';
  end if;
  if abs(v_revenue.gross_amount-v_settlement.gross_collected_amount)>0.01
     or v_revenue.currency<>v_settlement.currency then
    raise exception 'Provider revenue event does not match the settlement receipt';
  end if;
  if p_tax_amount+p_refund_amount+p_chargeback_amount+p_processing_cost>v_settlement.gross_collected_amount+0.01 then
    raise exception 'Reconciled deductions exceed the gross receipt';
  end if;

  v_net:=greatest(round(v_settlement.gross_collected_amount-p_tax_amount-p_refund_amount-p_chargeback_amount-p_processing_cost,2),0);
  v_beneficiary:=round(v_net*v_settlement.beneficiary_share_bps/10000.0,2);
  v_platform:=v_net-v_beneficiary;
  if v_beneficiary>0 and (v_settlement.owner_id is null or v_settlement.wallet_id is null) then
    raise exception 'Beneficiary wallet is not configured for the reconciled settlement';
  end if;

  perform pg_catalog.set_config('kora.allow_ticket_settlement_reconcile','true',true);
  update public.ticket_settlements
  set gross_amount=v_net,
      tax_amount=p_tax_amount,
      refund_amount=p_refund_amount,
      chargeback_amount=p_chargeback_amount,
      processing_cost=p_processing_cost,
      beneficiary_amount=v_beneficiary,
      platform_amount=v_platform,
      owner_id=case when v_beneficiary>0 then owner_id else null end,
      wallet_id=case when v_beneficiary>0 then wallet_id else null end,
      financials_reconciled=true,
      reconciled_by=p_reconciled_by,
      reconciled_at=pg_catalog.now(),
      reconciliation_reference=pg_catalog.btrim(p_reconciliation_reference)
  where id=v_settlement.id;

  insert into public.ticket_settlement_reconciliation_audit(
    settlement_id,revenue_event_id,reconciled_by,gross_collected_amount,
    tax_amount,refund_amount,chargeback_amount,processing_cost,commissionable_net,
    beneficiary_share_bps,beneficiary_amount,platform_amount,
    reconciliation_reference,evidence_review_attested
  ) values (
    v_settlement.id,v_settlement.revenue_event_id,p_reconciled_by,
    v_settlement.gross_collected_amount,p_tax_amount,p_refund_amount,p_chargeback_amount,p_processing_cost,
    v_net,v_settlement.beneficiary_share_bps,v_beneficiary,v_platform,
    pg_catalog.btrim(p_reconciliation_reference),true
  );
  return v_settlement.id;
end;
$$;
revoke all on function public.reconcile_ticket_settlement_financials(uuid,numeric,numeric,numeric,numeric,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.reconcile_ticket_settlement_financials(uuid,numeric,numeric,numeric,numeric,text,uuid,boolean) to service_role;

update public.platform_release_state
set schema_version=greatest(schema_version,31),updated_at=now()
where singleton=true;
