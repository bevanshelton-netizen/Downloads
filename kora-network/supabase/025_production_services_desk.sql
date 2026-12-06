-- KORA Production Services Desk v1.
-- Internal admin-only records. No creator revenue share or partner commission is calculated here.

create table if not exists public.production_contractors (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  trading_name text,
  entity_type text not null default 'individual' check (entity_type in ('individual','company','close_corporation','other')),
  contact_name text not null,
  email text not null,
  phone text,
  location text,
  service_categories text[] not null default '{}',
  portfolio_url text check (portfolio_url is null or portfolio_url ~ '^https://'),
  capabilities text,
  equipment text,
  rate_card jsonb not null default '{}'::jsonb check (jsonb_typeof(rate_card)='object'),
  insurance_status text not null default 'not_confirmed' check (insurance_status in ('not_confirmed','provided','not_applicable','expired')),
  tax_status text not null default 'not_confirmed' check (tax_status in ('not_confirmed','provided','not_applicable','review_required')),
  verification_reference text,
  agreement_reference text,
  agreement_signed_at timestamptz,
  verification_status text not null default 'pending' check (verification_status in ('pending','in_review','verified','rejected')),
  status text not null default 'pending' check (status in ('pending','approved','suspended','archived')),
  internal_notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists production_contractors_status_idx
  on public.production_contractors(status,verification_status,created_at desc);

create table if not exists public.production_service_requests (
  id uuid primary key default gen_random_uuid(),
  request_number text not null unique default ('PSR-' || to_char(now(),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))),
  platform_brand text not null check (platform_brand in ('kora','yhvh')),
  requester_type text not null check (requester_type in ('creator','production_partner','direct_client','platform')),
  requester_user_id uuid references public.profiles(id) on delete set null,
  requester_name text not null,
  requester_organisation text,
  originating_partner text,
  end_client_name text,
  project_name text not null,
  service_categories text[] not null default '{}',
  scope_description text not null,
  deliverables text,
  location text,
  requested_start_at timestamptz,
  requested_due_at timestamptz,
  estimated_budget numeric(14,2) check (estimated_budget is null or estimated_budget>=0),
  payer_type text not null check (payer_type in ('creator','production_partner','direct_client','kora','yhvh')),
  payer_name text not null,
  status text not null default 'submitted' check (status in ('submitted','reviewing','quoted','approved','booked','in_progress','delivered','accepted','cancelled','disputed')),
  internal_notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requested_due_at is null or requested_start_at is null or requested_due_at>=requested_start_at)
);

create index if not exists production_service_requests_status_idx
  on public.production_service_requests(status,created_at desc);
create index if not exists production_service_requests_platform_idx
  on public.production_service_requests(platform_brand,requester_type,created_at desc);

create table if not exists public.production_work_orders (
  id uuid primary key default gen_random_uuid(),
  work_order_number text not null unique default ('KPS-' || to_char(now(),'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))),
  request_id uuid not null references public.production_service_requests(id) on delete restrict,
  contractor_id uuid not null references public.production_contractors(id) on delete restrict,
  service_scope text not null,
  deliverables text,
  start_at timestamptz,
  due_at timestamptz,
  currency char(3) not null default 'ZAR' check (currency ~ '^[A-Z]{3}$'),
  fee_amount numeric(14,2) not null default 0 check (fee_amount>=0),
  expenses_amount numeric(14,2) not null default 0 check (expenses_amount>=0),
  coordination_fee numeric(14,2) not null default 0 check (coordination_fee>=0),
  vat_amount numeric(14,2) not null default 0 check (vat_amount>=0),
  total_amount numeric(14,2) generated always as (fee_amount+expenses_amount+coordination_fee+vat_amount) stored,
  deposit_required numeric(14,2) not null default 0 check (deposit_required>=0),
  payer_type text not null check (payer_type in ('creator','production_partner','direct_client','kora','yhvh')),
  payer_name text not null,
  payment_terms text,
  intellectual_property_terms text,
  cancellation_terms text,
  status text not null default 'quoted' check (status in ('draft','quoted','approved','booked','in_progress','delivered','accepted','cancelled','disputed')),
  approval_reference text,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deposit_required<=fee_amount+expenses_amount+coordination_fee+vat_amount),
  check (due_at is null or start_at is null or due_at>=start_at),
  check (status not in ('approved','booked','in_progress','delivered','accepted') or (approval_reference is not null and approved_at is not null and approved_by is not null))
);

create index if not exists production_work_orders_status_idx
  on public.production_work_orders(status,created_at desc);
create index if not exists production_work_orders_request_idx
  on public.production_work_orders(request_id,created_at desc);

create table if not exists public.production_payment_records (
  id uuid primary key default gen_random_uuid(),
  work_order_id uuid not null references public.production_work_orders(id) on delete restrict,
  entry_type text not null check (entry_type in ('invoice','deposit','payment','refund')),
  amount numeric(14,2) not null check (amount>0),
  currency char(3) not null default 'ZAR' check (currency ~ '^[A-Z]{3}$'),
  payment_reference text not null,
  evidence_reference text,
  status text not null default 'pending_verification' check (status in ('pending_verification','verified','rejected','voided')),
  recorded_by uuid references public.profiles(id) on delete set null,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique(work_order_id,payment_reference),
  check (status<>'verified' or (verified_by is not null and verified_at is not null))
);

create index if not exists production_payment_records_work_order_idx
  on public.production_payment_records(work_order_id,created_at desc);

create table if not exists public.production_service_audit_events (
  id bigint generated always as identity primary key,
  actor_user_id uuid references public.profiles(id) on delete set null,
  entity_type text not null check (entity_type in ('contractor','request','work_order','payment')),
  entity_id uuid not null,
  action text not null,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details)='object'),
  created_at timestamptz not null default now()
);

create index if not exists production_service_audit_entity_idx
  on public.production_service_audit_events(entity_type,entity_id,created_at desc);

create or replace function public.kora_production_touch_updated_at()
returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  new.updated_at=now();
  return new;
end;
$$;

drop trigger if exists production_contractors_touch on public.production_contractors;
create trigger production_contractors_touch before update on public.production_contractors
for each row execute function public.kora_production_touch_updated_at();

drop trigger if exists production_service_requests_touch on public.production_service_requests;
create trigger production_service_requests_touch before update on public.production_service_requests
for each row execute function public.kora_production_touch_updated_at();

drop trigger if exists production_work_orders_touch on public.production_work_orders;
create trigger production_work_orders_touch before update on public.production_work_orders
for each row execute function public.kora_production_touch_updated_at();

alter table public.production_contractors enable row level security;
alter table public.production_service_requests enable row level security;
alter table public.production_work_orders enable row level security;
alter table public.production_payment_records enable row level security;
alter table public.production_service_audit_events enable row level security;

create policy "production admins manage contractors" on public.production_contractors
for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

create policy "production admins manage requests" on public.production_service_requests
for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

create policy "production admins manage work orders" on public.production_work_orders
for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

create policy "production admins manage payment records" on public.production_payment_records
for all to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'))
with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

create policy "production admins read audit events" on public.production_service_audit_events
for select to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

grant select,insert,update,delete on public.production_contractors,public.production_service_requests,public.production_work_orders,public.production_payment_records to authenticated;
grant select on public.production_service_audit_events to authenticated;
grant all on public.production_contractors,public.production_service_requests,public.production_work_orders,public.production_payment_records,public.production_service_audit_events to service_role;
grant usage,select on sequence public.production_service_audit_events_id_seq to service_role;

insert into public.platform_release_events(actor_id,event_type,note)
select auth.uid(),'production_services_desk_schema_installed','Production Services Desk v1 schema installed; contractor payments remain separately verified.'
where to_regclass('public.platform_release_events') is not null;

update public.platform_release_state
set schema_version=greatest(schema_version,25),updated_at=now()
where singleton=true;
