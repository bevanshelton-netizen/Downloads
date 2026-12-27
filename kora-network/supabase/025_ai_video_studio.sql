-- KORA AI Video Studio: isolated generation-job ledger.
-- Run after migration 024. Provider execution remains disabled until explicitly enabled.
begin;

create table if not exists public.kora_ai_video_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  creator_id uuid not null references public.creators(id) on delete cascade,
  title text not null,
  prompt_text text not null check (char_length(prompt_text) between 20 and 4000),
  provider text not null default 'runway_dev',
  model text not null default 'muse_video_2',
  provider_task_id text unique,
  status text not null default 'queued'
    check (status in ('queued','submitted','processing','succeeded','import_pending','failed','cancelled')),
  duration_seconds integer not null check (duration_seconds between 4 and 30),
  aspect_ratio text not null default '720:1280'
    check (aspect_ratio in ('720:1280','1280:720','720:720','960:720','720:960','1680:720')),
  estimated_cost_usd numeric(10,2) not null check (estimated_cost_usd >= 0),
  actual_cost_usd numeric(10,2),
  provider_output_url text,
  kora_playback_id text,
  import_started_at timestamptz,
  error_code text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.kora_ai_video_assets (
  id uuid primary key default gen_random_uuid(),
  generation_job_id uuid not null unique references public.kora_ai_video_jobs(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  creator_id uuid not null references public.creators(id) on delete cascade,
  provider text not null,
  playback_id text not null unique,
  status text not null default 'ready' check (status in ('ready','hidden','deleted')),
  created_at timestamptz not null default now()
);

create index if not exists kora_ai_video_jobs_owner_created_idx
  on public.kora_ai_video_jobs(owner_id, created_at desc);
create index if not exists kora_ai_video_jobs_provider_task_idx
  on public.kora_ai_video_jobs(provider_task_id)
  where provider_task_id is not null;

alter table public.kora_ai_video_jobs enable row level security;
alter table public.kora_ai_video_assets enable row level security;

drop policy if exists "creators read own AI video jobs" on public.kora_ai_video_jobs;
create policy "creators read own AI video jobs"
  on public.kora_ai_video_jobs for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "creators read own AI video assets" on public.kora_ai_video_assets;
create policy "creators read own AI video assets"
  on public.kora_ai_video_assets for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.kora_ai_video_jobs from anon, authenticated;
revoke all on public.kora_ai_video_assets from anon, authenticated;
grant select on public.kora_ai_video_jobs, public.kora_ai_video_assets to authenticated;
grant all on public.kora_ai_video_jobs, public.kora_ai_video_assets to service_role;

update public.platform_release_state
set schema_version=greatest(schema_version,25),updated_at=now()
where singleton=true;

commit;
