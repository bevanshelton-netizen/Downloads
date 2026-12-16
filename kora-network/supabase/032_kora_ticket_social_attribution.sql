-- KORA LIVE schema 32: bind social referral clicks to ticket orders and completed conversions.
alter table public.ticket_orders
  add column if not exists social_post_id uuid references public.social_posts(id) on delete restrict,
  add column if not exists attribution_tracking_code text,
  add column if not exists attribution_captured_at timestamptz,
  add column if not exists attribution_conversion_recorded_at timestamptz;

alter table public.ticket_orders
  drop constraint if exists ticket_orders_social_attribution_shape_check,
  drop constraint if exists ticket_orders_attribution_conversion_state_check;
alter table public.ticket_orders
  add constraint ticket_orders_social_attribution_shape_check
  check(
    (social_post_id is null and attribution_tracking_code is null and attribution_captured_at is null)
    or
    (social_post_id is not null and attribution_tracking_code is not null and attribution_tracking_code ~ '^[a-f0-9]{18}
  ),
  add constraint ticket_orders_attribution_conversion_state_check
  check(attribution_conversion_recorded_at is null or status='complete');

create index if not exists ticket_orders_social_post_attribution_idx
  on public.ticket_orders(social_post_id,attribution_conversion_recorded_at)
  where social_post_id is not null;

create or replace function public.record_kora_ticket_social_conversion()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if old.status is distinct from 'complete'
     and new.status='complete'
     and new.social_post_id is not null
     and new.attribution_conversion_recorded_at is null then
    update public.social_posts
    set conversions=conversions+1,updated_at=pg_catalog.now()
    where id=new.social_post_id;

    update public.ticket_orders
    set attribution_conversion_recorded_at=pg_catalog.now()
    where id=new.id and attribution_conversion_recorded_at is null;
  end if;
  return new;
end;
$$;
revoke all on function public.record_kora_ticket_social_conversion() from public,anon,authenticated;
drop trigger if exists ticket_orders_social_conversion on public.ticket_orders;
create trigger ticket_orders_social_conversion
after update of status on public.ticket_orders
for each row execute function public.record_kora_ticket_social_conversion();

update public.platform_release_state
set schema_version=greatest(schema_version,32),updated_at=now()
where singleton=true;
 and attribution_captured_at is not null)
  ),
  add constraint ticket_orders_attribution_conversion_state_check
  check(attribution_conversion_recorded_at is null or status='complete');

create index if not exists ticket_orders_social_post_attribution_idx
  on public.ticket_orders(social_post_id,attribution_conversion_recorded_at)
  where social_post_id is not null;

create or replace function public.record_kora_ticket_social_conversion()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
begin
  if old.status is distinct from 'complete'
     and new.status='complete'
     and new.social_post_id is not null
     and new.attribution_conversion_recorded_at is null then
    update public.social_posts
    set conversions=conversions+1,updated_at=pg_catalog.now()
    where id=new.social_post_id;

    update public.ticket_orders
    set attribution_conversion_recorded_at=pg_catalog.now()
    where id=new.id and attribution_conversion_recorded_at is null;
  end if;
  return new;
end;
$$;
revoke all on function public.record_kora_ticket_social_conversion() from public,anon,authenticated;
drop trigger if exists ticket_orders_social_conversion on public.ticket_orders;
create trigger ticket_orders_social_conversion
after update of status on public.ticket_orders
for each row execute function public.record_kora_ticket_social_conversion();

update public.platform_release_state
set schema_version=greatest(schema_version,32),updated_at=now()
where singleton=true;
