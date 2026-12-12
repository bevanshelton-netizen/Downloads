-- KORA LIVE marketplace partnerships: dedicated artist/promoter pages,
-- transparent default 10% commission, and separately scoped exclusivity.
-- Ticketing/broadcast rights remain distinct and require signed agreements.
create table if not exists public.live_partner_pages (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete restrict,
 partner_type text not null check(partner_type in ('artist','promoter','festival','venue','management')),
 slug text not null unique check(slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
 display_name text not null check(char_length(display_name) between 2 and 140),
 country_code char(2) check(country_code is null or country_code ~ '^[A-Z]{2}$'),
 bio text check(bio is null or char_length(bio)<=4000),
 website_url text check(website_url is null or website_url ~ '^https://'),
 booking_email text,
 commission_bps integer not null default 1000 check(commission_bps between 0 and 5000),
 status text not null default 'pending' check(status in ('pending','verified','published','suspended','closed')),
 verified_at timestamptz,
 published_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check((status='published' and published_at is not null) or status<>'published')
);
create index if not exists live_partner_pages_public_idx on public.live_partner_pages(status,partner_type,display_name);
create index if not exists live_partner_pages_owner_idx on public.live_partner_pages(owner_id,status);

create table if not exists public.live_partner_agreements (
 id uuid primary key default gen_random_uuid(),
 partner_page_id uuid not null references public.live_partner_pages(id) on delete restrict,
 agreement_type text not null check(agreement_type in ('standard_marketplace','exclusive_event_marketing','exclusive_ticket_sales','content_broadcast','sponsorship_sales','custom')),
 status text not null default 'draft' check(status in ('draft','under_review','signed','active','expired','terminated')),
 scope_description text not null check(char_length(scope_description) between 10 and 4000),
 territory_codes text[] not null default '{}',
 starts_at timestamptz,
 ends_at timestamptz,
 commission_bps integer not null default 1000 check(commission_bps between 0 and 10000),
 exclusivity_scope text,
 signed_document_ref text,
 signed_at timestamptz,
 approved_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(ends_at is null or starts_at is null or ends_at>starts_at),
 check(status not in ('signed','active') or (signed_at is not null and signed_document_ref is not null)),
 check(agreement_type not in ('exclusive_event_marketing','exclusive_ticket_sales','content_broadcast') or char_length(coalesce(exclusivity_scope,''))>=5)
);
create index if not exists live_partner_agreements_page_status_idx on public.live_partner_agreements(partner_page_id,status,starts_at desc);

create table if not exists public.live_marketplace_sales (
 id uuid primary key default gen_random_uuid(),
 partner_page_id uuid not null references public.live_partner_pages(id) on delete restrict,
 agreement_id uuid references public.live_partner_agreements(id) on delete restrict,
 external_order_ref text,
 sale_category text not null check(sale_category in ('ticket','merchandise','vip','fan_experience','digital_product','sponsorship','other')),
 currency char(3) not null,
 gross_collected numeric(14,2) not null check(gross_collected>=0),
 taxes numeric(14,2) not null default 0 check(taxes>=0),
 refunds numeric(14,2) not null default 0 check(refunds>=0),
 processing_cost numeric(14,2) not null default 0 check(processing_cost>=0),
 commission_bps integer not null check(commission_bps between 0 and 10000),
 commissionable_amount numeric(14,2) generated always as (greatest(gross_collected-taxes-refunds-processing_cost,0)) stored,
 kora_commission numeric(14,2) generated always as (round(greatest(gross_collected-taxes-refunds-processing_cost,0)*commission_bps/10000,2)) stored,
 partner_net numeric(14,2) generated always as (greatest(gross_collected-taxes-refunds-processing_cost,0)-round(greatest(gross_collected-taxes-refunds-processing_cost,0)*commission_bps/10000,2)) stored,
 payment_status text not null default 'pending' check(payment_status in ('pending','collected','partially_refunded','refunded','disputed','void')),
 settlement_status text not null default 'not_due' check(settlement_status in ('not_due','due','processing','settled','held')),
 occurred_at timestamptz not null default now(),
 settled_at timestamptz,
 created_at timestamptz not null default now(),
 unique(partner_page_id,external_order_ref)
);
create index if not exists live_marketplace_sales_partner_time_idx on public.live_marketplace_sales(partner_page_id,occurred_at desc);
create index if not exists live_marketplace_sales_settlement_idx on public.live_marketplace_sales(settlement_status,payment_status,occurred_at);

alter table public.live_partner_pages enable row level security;
alter table public.live_partner_agreements enable row level security;
alter table public.live_marketplace_sales enable row level security;
create policy "public reads published partner pages" on public.live_partner_pages for select to anon,authenticated using(status='published' or owner_id=auth.uid() or public.is_staff());
create policy "partner owner reads agreements" on public.live_partner_agreements for select to authenticated using(public.is_staff() or exists(select 1 from public.live_partner_pages p where p.id=partner_page_id and p.owner_id=auth.uid()));
create policy "partner owner reads sales" on public.live_marketplace_sales for select to authenticated using(public.is_staff() or exists(select 1 from public.live_partner_pages p where p.id=partner_page_id and p.owner_id=auth.uid()));
revoke all on public.live_partner_pages,public.live_partner_agreements,public.live_marketplace_sales from anon,authenticated;
grant select on public.live_partner_pages to anon,authenticated;
grant select on public.live_partner_agreements,public.live_marketplace_sales to authenticated;
grant all on public.live_partner_pages,public.live_partner_agreements,public.live_marketplace_sales to service_role;

-- Atomic attribution: only published posts in active campaigns are counted.
create or replace function public.record_kora_social_click(p_tracking_code text,p_referrer_host text default null)
returns table(destination_path text)
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_post public.social_posts%rowtype;
begin
 select sp.* into v_post
 from public.social_posts sp
 join public.social_campaigns sc on sc.id=sp.campaign_id
 join public.ticket_events te on te.id=sc.event_id
 where sp.tracking_code=p_tracking_code and sp.status='published'
   and sc.status='active' and te.status='published';
 if not found then return; end if;
 insert into public.social_clicks(post_id,referrer_host) values(v_post.id,left(p_referrer_host,200));
 update public.social_posts set clicks=clicks+1,updated_at=now() where id=v_post.id;
 return query select v_post.destination_path;
end $$;
revoke all on function public.record_kora_social_click(text,text) from public,anon,authenticated;
grant execute on function public.record_kora_social_click(text,text) to service_role;

update public.platform_release_state set schema_version=greatest(schema_version,26),updated_at=now() where singleton=true;
