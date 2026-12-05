import fs from 'node:fs';
import path from 'node:path';

const root=process.cwd(),failures=[];let passed=0;
function read(relative){return fs.readFileSync(path.join(root,relative),'utf8');}
function check(name,condition){if(condition){passed++;console.log('PASS  '+name);}else{failures.push(name);console.error('FAIL  '+name);}}

const migration=read('supabase/023_partner_gateway.sql');
const pilotMigration=read('supabase/024_partner_pilot.sql');
const auditMigration=read('supabase/029_kora_live_partner_verification_audit.sql');
const partnerActions=read('app/admin/live-partners/actions.ts');
const partnerAdmin=read('app/admin/live-partners/page.tsx');
const lib=read('lib/partner-gateway.ts');
const handoff=read('app/go/[partner]/[asset]/route.ts');
const catalogue=read('app/api/partners/catalogue/route.ts');
const conversions=read('app/api/partners/conversions/route.ts');
const dashboard=read('app/partner/page.tsx');
const pilotDashboard=read('app/partner/pilot/page.tsx');
const pilotPublic=read('app/partners/pilot/page.tsx');
const productionBootstrap=read('scripts/build-production-bootstrap.mjs');
const sharedBootstrap=read('scripts/build-shared-supabase-bootstrap.mjs');
const freshDb=read('scripts/bootstrap-production-db.sh');
const ensureDb=read('scripts/ensure-production-db.sh');

check('Direct playback requires a verified rights grant',migration.includes("v_required:=case when v_asset.access_mode='authenticated' then 'authenticated' else 'stream' end")&&migration.includes("r.status='verified'"));
check('Unverified direct/authenticated access is blocked',migration.includes("return query select 'blocked','verified_rights_grant_required'"));
check('Catalogue destinations reject direct media manifests',migration.includes('m3u8|mpd')&&catalogue.includes('isDirectMediaUrl'));
check('Catalogue ingestion cannot assign playback rights',catalogue.includes("access_mode: 'handoff'")&&!catalogue.includes('partner_rights_grants'));
check('Partner webhook credentials are stored as hashes',migration.includes('key_hash text not null unique')&&lib.includes("createHash('sha256')"));
check('Conversion webhook requires partner key header',conversions.includes("x-kora-partner-key"));
check('Reported conversions are not automatically verified revenue',conversions.includes("status: 'reported'"));
check('External handoff is gated by the rights decision RPC',handoff.includes('getPartnerAccess')&&handoff.includes("decision.action !== 'handoff'"));
check('External handoff logs attribution before redirect',handoff.indexOf("from('partner_referrals')")>=0&&handoff.lastIndexOf('NextResponse.redirect(destination')>handoff.indexOf("from('partner_referrals')"));
check('Partner dashboard separates verified from reported conversions',dashboard.includes("status === 'verified'")&&dashboard.includes('Verified attributable revenue'));
check('No public client can read partner webhook keys',migration.includes('revoke all on public.partner_webhook_keys from anon,authenticated'));
check('Rights resolver is server-only',migration.includes('revoke all on function public.partner_asset_access(uuid,text) from public,anon,authenticated')&&migration.includes('grant execute on function public.partner_asset_access(uuid,text) to service_role'));
check('Security-definer membership helper lives outside exposed public schema',migration.includes('create schema if not exists kora_private')&&migration.includes('function kora_private.is_partner_member')&&migration.includes("security definer set search_path=''"));
check('Partner audit trigger helper lives in private schema',migration.includes('function kora_private.kora_partner_audit_trigger')&&migration.includes('revoke all on function kora_private.kora_partner_audit_trigger() from public'));
check('Rights resolver pins an empty search path',migration.includes("function public.partner_asset_access")&&migration.includes("language plpgsql stable security definer set search_path='' as $kora$"));
check('Partner RLS policies declare caller roles',migration.includes('to anon,authenticated')&&migration.includes('to authenticated'));
check('Partner audit identity sequence is explicitly service-role accessible',migration.includes('grant usage,select on sequence public.partner_audit_log_id_seq to service_role'));
check('Partner gateway avoids storing IP addresses',!migration.includes('ip_address')&&!migration.includes('user_agent'));
check('Dedicated production bootstrap includes schema 032',productionBootstrap.includes('"028_kora_live_verified_partner_publication.sql"')&&productionBootstrap.includes('"029_kora_live_partner_verification_audit.sql"')&&productionBootstrap.includes('"030_ikhokha_ticket_checkout_and_settlement.sql"')&&productionBootstrap.includes('"031_ticket_net_settlement_reconciliation.sql"')&&productionBootstrap.includes('"032_kora_ticket_social_attribution.sql"')&&productionBootstrap.includes('schema32'));
check('Shared Supabase bootstrap includes schema 032',sharedBootstrap.includes('"028_kora_live_verified_partner_publication.sql"')&&sharedBootstrap.includes('"029_kora_live_partner_verification_audit.sql"')&&sharedBootstrap.includes('"030_ikhokha_ticket_checkout_and_settlement.sql"')&&sharedBootstrap.includes('"031_ticket_net_settlement_reconciliation.sql"')&&sharedBootstrap.includes('"032_kora_ticket_social_attribution.sql"')&&sharedBootstrap.includes('schema32'));
check('Fresh production DB bootstrap includes migration 032',freshDb.includes('supabase/028_kora_live_verified_partner_publication.sql')&&freshDb.includes('supabase/029_kora_live_partner_verification_audit.sql')&&freshDb.includes('supabase/030_ikhokha_ticket_checkout_and_settlement.sql')&&freshDb.includes('supabase/031_ticket_net_settlement_reconciliation.sql')&&freshDb.includes('supabase/032_kora_ticket_social_attribution.sql')&&freshDb.includes('"32"'));
check('Production DB activation advances through migration 032',ensureDb.includes('supabase/028_kora_live_verified_partner_publication.sql')&&ensureDb.includes('supabase/029_kora_live_partner_verification_audit.sql')&&ensureDb.includes('supabase/030_ikhokha_ticket_checkout_and_settlement.sql')&&ensureDb.includes('supabase/031_ticket_net_settlement_reconciliation.sql')&&ensureDb.includes('supabase/032_kora_ticket_social_attribution.sql')&&ensureDb.includes('schema=32'));
check('Verification audit rows reject update and delete',auditMigration.includes('before update or delete')&&auditMigration.includes('are immutable'));
check('Legacy publication RPC signature is removed',auditMigration.includes('drop function if exists public.publish_verified_kora_partner(uuid,uuid,text,text,uuid)'));
check('Publication RPC requires evidence-review attestation',auditMigration.includes('p_evidence_review_attested is distinct from true')&&partnerActions.includes('p_evidence_review_attested:evidenceReviewAttested'));
check('Admin publication form requires explicit evidence inspection attestation',partnerAdmin.includes('name="evidence_review_attested"')&&partnerAdmin.includes('required'));
if(failures.length){failures.forEach(x=>console.error('- '+x));process.exit(1);}
