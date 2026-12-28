import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const failures = [];
let passed = 0;
function read(relative) { return fs.readFileSync(path.join(root, relative), 'utf8'); }
function check(name, condition) {
  if (condition) { passed += 1; console.log(`PASS  ${name}`); }
  else { failures.push(name); console.error(`FAIL  ${name}`); }
}

const route = read('app/api/studio/ai-video/generations/route.ts');
const page = read('app/studio/ai-video/page.tsx');
const applications = read('supabase/008_creator_economy_family.sql');
const migration = read('supabase/025_ai_video_studio.sql');
const importRoute = read('app/api/studio/ai-video/generations/[id]/route.ts');

const routeCreator = route.indexOf(".from('creators')");
const routeApproval = route.indexOf(".from('creator_applications')");
const routeApprovalFilter = route.indexOf(".eq('status', 'accepted')", routeApproval);
const routeReject = route.indexOf("if (!creator || !approval)");
const routeAdmin = route.indexOf('createAdminClient()');
const routeProvider = route.indexOf('fetch(`${RUNWAY_API}/text_to_video`');
const routeStorageGate = route.indexOf('const mediaStorageReady');
const routeStorageReject = route.indexOf('if (!mediaStorageReady)');

check('Generation endpoint requires an authenticated user before creator lookup', route.indexOf('supabase.auth.getUser()') >= 0 && route.indexOf('if (!user)') > route.indexOf('supabase.auth.getUser()') && routeCreator > route.indexOf('if (!user)'));
check('Generation endpoint loads the creator application for the authenticated user', routeApproval > routeCreator && route.includes(".eq('user_id', user.id)"));
check('Generation endpoint requires the staff-approved accepted state', routeApprovalFilter > routeApproval && routeReject > routeApprovalFilter);
check('Approval rejection occurs before privileged database access', routeReject > 0 && routeAdmin > routeReject);
check('Approval rejection occurs before any paid provider request', routeReject > 0 && routeProvider > routeReject);
check('Managed Cloudflare storage is required before paid generation', routeStorageGate > 0 && routeStorageReject > routeStorageGate && routeStorageReject < routeProvider);
check('Storage preflight requires the Cloudflare account, Stream token and customer code', ['CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_STREAM_TOKEN','CLOUDFLARE_STREAM_CUSTOMER_CODE'].every((key) => route.includes(`process.env.${key}`)));
check('Storage preflight runs before privileged job creation', routeStorageReject > 0 && routeAdmin > routeStorageReject);
check('Creator profile verified flag is not used as authorization', !/\.eq\(['"]verified['"]/.test(route) && !/creator\.verified/.test(route));
check('Creator application status is constrained to known workflow states', /status text not null default 'submitted' check \(status in \('submitted','reviewing','accepted','declined','waitlisted'\)\)/.test(applications));
check('Applicants can read only their own application (or staff can read)', applications.includes('create policy "creator applicant reads own" on public.creator_applications') && applications.includes('for select using (user_id = auth.uid() or public.is_staff())'));
check('Only staff policy grants application management authority', applications.includes('create policy "staff manages creator applications" on public.creator_applications') && applications.includes('for all using (public.is_staff()) with check (public.is_staff())'));
check('Studio page independently gates access on accepted application', page.indexOf(".from('creator_applications')") > page.indexOf(".from('creators')") && page.includes(".eq('status', 'accepted')") && page.includes('if (!creator || !approval) redirect'));
check('Studio page does not authorize from creator-editable verified flag', !page.includes('if (!creator || !creator.verified)'));
check('Generation jobs remain owner-scoped under RLS', migration.includes('using (owner_id = (select auth.uid()))'));
check('AI video jobs and assets are not directly writable by authenticated users', migration.includes('revoke all on public.kora_ai_video_jobs from anon, authenticated') && migration.includes('revoke all on public.kora_ai_video_assets from anon, authenticated'));
check('Import retry reuses a previously persisted Cloudflare playback UID', importRoute.includes('else if (job.kora_playback_id)') && importRoute.includes('Reuse the persisted Cloudflare UID'));
const playbackUidSave = importRoute.indexOf('kora_playback_id: playbackId, import_started_at: null');
const assetLedgerInsert = importRoute.indexOf(".from('kora_ai_video_assets').insert");
check('Imported playback UID is persisted before asset-ledger registration', playbackUidSave > 0 && assetLedgerInsert > playbackUidSave && /\.update\(\{\s*kora_playback_id:\s*playbackId,\s*import_started_at:\s*null\s*\}\)/.test(importRoute.slice(Math.max(0, playbackUidSave - 100), playbackUidSave + 100)));
check('Concurrent asset-ledger insert is reconciled to the registered asset', importRoute.includes('const { data: racedAsset }') && importRoute.includes('racedAsset.playback_id'));
check('Media import uses an atomic expiring lease to prevent overlapping uploads', migration.includes('import_started_at timestamptz') && importRoute.includes(".or(`import_started_at.is.null,import_started_at.lt.${staleLease}`)") && importRoute.includes('const { data: lease, error: leaseError }'));
check('A request that loses the import lease returns without writing stale job state', importRoute.includes('if (!lease) {') && importRoute.includes('importInProgress: true') && importRoute.includes('Return without writing stale job'));
check('A stale request cannot clear a playback UID already saved by another importer', importRoute.includes("...(playbackId ? { kora_playback_id: playbackId } : {})"));
check('Import lease is cleared after playback UID persistence and only by its owning request on failure', importRoute.includes('kora_playback_id: playbackId, import_started_at: null') && importRoute.includes("update({ import_started_at: null })") && importRoute.includes(".eq('import_started_at', importLeaseAt)"));
check('Generation status is not reported as saved when the durable job update fails', importRoute.includes('const { error: jobSaveError }') && importRoute.includes('if (jobSaveError)') && importRoute.includes('Refresh to retry safely.'));

console.log(`\\nKORA AI Video approval guard: ${passed} passed, ${failures.length} failed.`);
if (failures.length) {
  console.error('\\nAI Video approval violations:');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
