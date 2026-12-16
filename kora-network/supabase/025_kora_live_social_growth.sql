-- KORA LIVE social growth and campaign attribution.
-- No social-platform credentials are stored in Postgres. OAuth tokens belong in IZAKHONO VAULT.
create table if not exists public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  platform text not null check(platform in ('facebook','instagram','tiktok','youtube','x','snapchat','whatsapp','telegram','linkedin')),
  account_name text not null check(char_length(account_name) between 2 and 120),
  profile_url text,
  connection_status text not null default 'not_connected' check(connection_status in ('not_connected','connected','reauth_required','disabled')),
  integration_mode text not null default 'manual' check(integration_mode in ('manual','oauth_api')),
  token_reference text,
  connected_at timestamptz,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(profile_url is null or profile_url ~ '^https://')
);

create table if not exists public.social_campaigns (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.ticket_events(id) on delete restrict,
  name text not null check(char_length(name) between 3 and 160),
  objective text not null default 'ticket_referrals' check(objective in ('ticket_referrals','event_awareness','artist_discovery','sponsorship')),
  status text not null default 'draft' check(status in ('draft','approved','active','paused','completed','cancelled')),
  paid_budget numeric(14,2) not null default 0 check(paid_budget >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(ends_at is null or starts_at is null or ends_at > starts_at)
);

create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.social_campaigns(id) on delete cascade,
  platform text not null check(platform in ('facebook','instagram','tiktok','youtube','x','snapchat','whatsapp','telegram','linkedin')),
  content text not null check(char_length(content) between 10 and 5000),
  destination_path text not null,
  tracking_code text not null unique,
  status text not null default 'draft' check(status in ('draft','approved','published','failed','cancelled')),
  scheduled_at timestamptz,
  published_at timestamptz,
  published_url text,
  platform_post_id text,
  impressions bigint not null default 0 check(impressions >= 0),
  engagements bigint not null default 0 check(engagements >= 0),
  clicks bigint not null default 0 check(clicks >= 0),
  conversions bigint not null default 0 check(conversions >= 0),
  metrics_source text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(destination_path like '/tickets/%' or destination_path like '/events/%' or destination_path like '/artists/%'),
  check(published_url is null or published_url ~ '^https://')
);

create table if not exists public.social_clicks (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.social_posts(id) on delete cascade,
  clicked_at timestamptz not null default now(),
  referrer_host text
);

create index if not exists social_campaigns_event_status_idx on public.social_campaigns(event_id,status,created_at desc);
create index if not exists social_posts_campaign_platform_idx on public.social_posts(campaign_id,platform,status);
create index if not exists social_posts_tracking_code_idx on public.social_posts(tracking_code) where status='published';
create index if not exists social_clicks_post_time_idx on public.social_clicks(post_id,clicked_at desc);

alter table public.social_accounts enable row level security;
alter table public.social_campaigns enable row level security;
alter table public.social_posts enable row level security;
alter table public.social_clicks enable row level security;

create policy "staff manages social accounts" on public.social_accounts for all to authenticated using(public.is_staff()) with check(public.is_staff());
create policy "staff manages social campaigns" on public.social_campaigns for all to authenticated using(public.is_staff()) with check(public.is_staff());
create policy "staff manages social posts" on public.social_posts for all to authenticated using(public.is_staff()) with check(public.is_staff());
create policy "staff reads social clicks" on public.social_clicks for select to authenticated using(public.is_staff());

revoke all on public.social_accounts,public.social_campaigns,public.social_posts,public.social_clicks from anon,authenticated;
grant select,insert,update,delete on public.social_accounts,public.social_campaigns,public.social_posts to authenticated;
grant select on public.social_clicks to authenticated;
grant all on public.social_accounts,public.social_campaigns,public.social_posts,public.social_clicks to service_role;
grant usage,select on sequence public.social_clicks_id_seq to service_role;

update public.platform_release_state set schema_version=greatest(schema_version,25),updated_at=now() where singleton=true;
