-- KORA LIVE: explicit evidence-backed partner verification and publication gate.
alter table public.live_partner_pages
  add column if not exists identity_evidence_ref text,
  add column if not exists authority_evidence_ref text,
  add column if not exists verified_by uuid references public.profiles(id) on delete set null;

create or replace function public.publish_verified_kora_partner(
  p_partner_page_id uuid,
  p_agreement_id uuid,
  p_identity_evidence_ref text,
  p_authority_evidence_ref text,
  p_verified_by uuid
) returns void
language plpgsql
security definer
set search_path=public,pg_temp
as $$
begin
  if p_identity_evidence_ref is null or length(btrim(p_identity_evidence_ref)) < 4
     or p_authority_evidence_ref is null or length(btrim(p_authority_evidence_ref)) < 4 then
    raise exception 'Identity and representation-authority evidence references are required';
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
      and (a.starts_at is null or a.starts_at<=now())
      and (a.ends_at is null or a.ends_at>now())
  ) then
    raise exception 'A currently valid, signed and activated standard marketplace agreement is required';
  end if;

  update public.live_partner_pages
  set identity_evidence_ref=btrim(p_identity_evidence_ref),
      authority_evidence_ref=btrim(p_authority_evidence_ref),
      verified_by=p_verified_by,
      verified_at=now(),
      status='published',
      published_at=now(),
      updated_at=now()
  where id=p_partner_page_id and status in ('pending','verified');

  if not found then
    raise exception 'Partner page is not pending verification or has already changed';
  end if;
end;
$$;

revoke all on function public.publish_verified_kora_partner(uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.publish_verified_kora_partner(uuid,uuid,text,text,uuid) to service_role;

update public.platform_release_state
set schema_version=greatest(schema_version,28),updated_at=now()
where singleton=true;
