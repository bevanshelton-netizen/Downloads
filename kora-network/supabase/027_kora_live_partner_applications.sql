-- KORA LIVE partner applications and controlled approval workflow.
create table if not exists public.live_partner_applications (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 partner_type text not null check(partner_type in ('artist','promoter','festival','venue','management')),
 display_name text not null check(char_length(display_name) between 2 and 140),
 country_code char(2) not null check(country_code ~ '^[A-Z]{2}$'),
 contact_email text not null check(char_length(contact_email) between 5 and 254),
 bio text not null check(char_length(bio) between 40 and 4000),
 website_url text check(website_url is null or website_url ~ '^https://'),
 authority_confirmed boolean not null default false,
 terms_accepted boolean not null default false,
 status text not null default 'submitted' check(status in ('submitted','reviewing','approved','declined')),
 review_notes text,
 reviewed_by uuid references public.profiles(id) on delete set null,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(user_id,display_name),
 check(authority_confirmed=true and terms_accepted=true)
);
create index if not exists live_partner_applications_status_idx on public.live_partner_applications(status,created_at);
alter table public.live_partner_applications enable row level security;
create policy "partner applicant reads own submission" on public.live_partner_applications for select to authenticated using(user_id=auth.uid() or public.is_staff());
create policy "authenticated partner submits application" on public.live_partner_applications for insert to authenticated with check(user_id=auth.uid() and status='submitted' and authority_confirmed=true and terms_accepted=true);
revoke all on public.live_partner_applications from anon,authenticated;
grant select,insert on public.live_partner_applications to authenticated;
grant all on public.live_partner_applications to service_role;
update public.platform_release_state set schema_version=greatest(schema_version,27),updated_at=now() where singleton=true;
