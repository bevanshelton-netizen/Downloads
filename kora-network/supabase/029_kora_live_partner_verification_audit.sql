-- KORA LIVE schema 29: immutable partner verification audit trail.
-- This records the exact evidence references reviewed, the signed agreement,
-- the administrator and an explicit review attestation. It does not claim to
-- independently authenticate the source documents.
create table if not exists public.live_partner_verification_audit (
  id uuid primary key default gen_random_uuid(),
  partner_page_id uuid not null references public.live_partner_pages(id) on delete restrict,
  agreement_id uuid not null references public.live_partner_agreements(id) on delete restrict,
  verified_by uuid not null references public.profiles(id) on delete restrict,
  identity_evidence_ref text not null check(char_length(btrim(identity_evidence_ref)) between 4 and 512),
  authority_evidence_ref text not null check(char_length(btrim(authority_evidence_ref)) between 4 and 512),
  evidence_review_attested boolean not null check(evidence_review_attested=true),
  outcome text not null check(outcome='published'),
  recorded_at timestamptz not null default now(),
  unique(partner_page_id)
);
create index if not exists live_partner_verification_audit_actor_idx
  on public.live_partner_verification_audit(verified_by,recorded_at desc);

alter table public.live_partner_verification_audit enable row level security;
revoke all on public.live_partner_verification_audit from public,anon,authenticated;
grant all on public.live_partner_verification_audit to service_role;

create or replace function public.prevent_kora_partner_verification_audit_mutation()
returns trigger
language plpgsql
set search_path=pg_catalog
as $$
begin
  raise exception 'KORA partner verification audit records are immutable';
end;
$$;
revoke all on function public.prevent_kora_partner_verification_audit_mutation() from public,anon,authenticated;
drop trigger if exists live_partner_verification_audit_immutable on public.live_partner_verification_audit;
create trigger live_partner_verification_audit_immutable
before update or delete on public.live_partner_verification_audit
for each row execute function public.prevent_kora_partner_verification_audit_mutation();

-- Remove the prior RPC signature so it cannot bypass the new attestation/audit step.
drop function if exists public.publish_verified_kora_partner(uuid,uuid,text,text,uuid);

create or replace function public.publish_verified_kora_partner(
  p_partner_page_id uuid,
  p_agreement_id uuid,
  p_identity_evidence_ref text,
  p_authority_evidence_ref text,
  p_verified_by uuid,
  p_evidence_review_attested boolean
) returns void
language plpgsql
security definer
set search_path=''
as $$
begin
  if p_identity_evidence_ref is null or pg_catalog.length(pg_catalog.btrim(p_identity_evidence_ref)) not between 4 and 512
     or p_authority_evidence_ref is null or pg_catalog.length(pg_catalog.btrim(p_authority_evidence_ref)) not between 4 and 512 then
    raise exception 'Identity and representation-authority evidence references are required';
  end if;
  if p_evidence_review_attested is distinct from true then
    raise exception 'Administrator must attest that the referenced evidence was inspected';
  end if;
  if not exists (
    select 1 from public.profiles
    where id=p_verified_by and role='admin'
  ) then
    raise exception 'An authenticated administrator must perform verification';
  end if;
  if not exists (
    select 1 from public.live_partner_agreements a
    where a.id=p_agreement_id
      and a.partner_page_id=p_partner_page_id
      and a.agreement_type='standard_marketplace'
      and a.status='active'
      and a.signed_at is not null
      and a.signed_document_ref is not null
      and (a.starts_at is null or a.starts_at<=pg_catalog.now())
      and (a.ends_at is null or a.ends_at>pg_catalog.now())
  ) then
    raise exception 'A currently valid, signed and activated standard marketplace agreement is required';
  end if;

  update public.live_partner_pages
  set identity_evidence_ref=pg_catalog.btrim(p_identity_evidence_ref),
      authority_evidence_ref=pg_catalog.btrim(p_authority_evidence_ref),
      verified_by=p_verified_by,
      verified_at=pg_catalog.now(),
      status='published',
      published_at=pg_catalog.now(),
      updated_at=pg_catalog.now()
  where id=p_partner_page_id and status in ('pending','verified');
  if not found then
    raise exception 'Partner page is not pending verification or has already changed';
  end if;

  insert into public.live_partner_verification_audit(
    partner_page_id,agreement_id,verified_by,identity_evidence_ref,
    authority_evidence_ref,evidence_review_attested,outcome
  ) values (
    p_partner_page_id,p_agreement_id,p_verified_by,
    pg_catalog.btrim(p_identity_evidence_ref),
    pg_catalog.btrim(p_authority_evidence_ref),true,'published'
  );
end;
$$;
revoke all on function public.publish_verified_kora_partner(uuid,uuid,text,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.publish_verified_kora_partner(uuid,uuid,text,text,uuid,boolean) to service_role;

update public.platform_release_state
set schema_version=greatest(schema_version,29),updated_at=now()
where singleton=true;
