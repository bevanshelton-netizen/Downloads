import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { starterCatalog } from '@/lib/ott/catalog';
import { authorizePlayback } from '@/lib/ott/gateway';
import { isSupportedDevice, preferredProtocol, supportedDevices, type KoraDevice } from '@/lib/ott/devices';
import { entitlementForProduction, type KoraProductionAccessMode } from '@/lib/ott/production';
import { authorizeProductionAccess } from '@/lib/ott/production-access-policy.mjs';
import { createSignedPlaybackUrl } from '@/lib/video';
import type { KoraEntitlement } from '@/lib/ott/entitlements';
import type { KoraPlaybackProtocol } from '@/lib/ott/playback';

const contentTypes = new Set<KoraEntitlement>(['live', 'vod', 'fast', 'sports', 'music', 'kids', 'faith', 'creator']);
const protocols = new Set<KoraPlaybackProtocol>(['hls', 'dash']);
const accessModes = new Set<KoraProductionAccessMode>(['free', 'ad_supported', 'premium', 'pay_per_view']);

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const contentId = String(body.contentId ?? '');
  const productionId = String(body.productionId ?? '');
  const deviceValue = String(body.device ?? 'web');
  if (!isSupportedDevice(deviceValue)) return NextResponse.json({ error: 'Unsupported KORA device' }, { status: 400 });
  const device = deviceValue as KoraDevice;
  const requestedProtocol = String(body.protocol ?? preferredProtocol(device)) as KoraPlaybackProtocol;
  const protocol = protocols.has(requestedProtocol) ? requestedProtocol : preferredProtocol(device);
  let contentType = String(body.contentType ?? 'live') as KoraEntitlement;

  if (!contentId && !productionId) return NextResponse.json({ error: 'contentId or productionId is required' }, { status: 400 });
  if (!contentTypes.has(contentType) && !productionId) return NextResponse.json({ error: 'Unsupported content type' }, { status: 400 });
  if (!supportedDevices[device].playback.includes(protocol)) return NextResponse.json({ error: 'Playback protocol is not supported by this device' }, { status: 400 });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let subscription;

  if (user) {
    const { data, error } = await supabase
      .from('subscriptions')
      .select('user_id,status,current_period_end,plan')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .gt('current_period_end', new Date().toISOString())
      .limit(1)
      .maybeSingle();
    if (error) return NextResponse.json({ ok: false, reason: 'subscription_verification_unavailable' }, { status: 503 });
    if (data) {
      const plan = String(data.plan ?? 'premium');
      const allowedPlans = new Set(['free', 'premium', 'sports', 'family', 'enterprise']);
      subscription = {
        userId: user.id,
        plan: (allowedPlans.has(plan) ? plan : 'premium') as 'free' | 'premium' | 'sports' | 'family' | 'enterprise',
        active: true,
        startsAt: new Date().toISOString(),
        endsAt: data.current_period_end ?? undefined,
      };
    }
  }

  let resolvedContent: { id: string; active: boolean; accessAllowed?: boolean } | undefined;
  let productionPlaybackId: string | null = null;
  let adsRequired = false;

  if (productionId) {
    const { data: production, error: productionError } = await supabase
      .from('productions')
      .select('id,access_mode,status')
      .eq('id', productionId)
      .maybeSingle();
    if (productionError) return NextResponse.json({ ok: false, reason: 'content_verification_unavailable' }, { status: 503 });
    if (!production || production.status !== 'published') return NextResponse.json({ ok: false, reason: 'content_not_found' }, { status: 404 });
    if (!accessModes.has(production.access_mode as KoraProductionAccessMode)) return NextResponse.json({ ok: false, reason: 'content_not_found' }, { status: 404 });

    const accessMode = production.access_mode as KoraProductionAccessMode;
    let hasCompletedPurchase = false;
    if (accessMode === 'pay_per_view' && user) {
      const { data: purchase, error: purchaseError } = await supabase
        .from('purchases')
        .select('id')
        .eq('user_id', user.id)
        .eq('production_id', production.id)
        .eq('status', 'complete')
        .limit(1)
        .maybeSingle();
      if (purchaseError) return NextResponse.json({ ok: false, reason: 'purchase_verification_unavailable' }, { status: 503 });
      hasCompletedPurchase = Boolean(purchase);
    }

    const access = authorizeProductionAccess({
      accessMode,
      hasActiveSubscription: Boolean(subscription?.active),
      hasCompletedPurchase,
    });
    if (!access.allowed) return NextResponse.json({ ok: false, reason: access.reason }, { status: 403 });
    adsRequired = access.adsRequired === true;
    contentType = entitlementForProduction(accessMode);

    const { data: episode, error: episodeError } = await supabase
      .from('episodes')
      .select('id,production_id,status,playback_id')
      .eq('id', contentId)
      .eq('production_id', production.id)
      .maybeSingle();
    if (episodeError) return NextResponse.json({ ok: false, reason: 'episode_verification_unavailable' }, { status: 503 });
    if (!episode || episode.status !== 'published' || !episode.playback_id) return NextResponse.json({ ok: false, reason: 'content_not_found' }, { status: 404 });

    productionPlaybackId = episode.playback_id;
    resolvedContent = { id: episode.id, active: true, accessAllowed: true };
  }

  const decision = authorizePlayback(
    { catalog: starterCatalog, subscription, content: resolvedContent },
    { contentId, device, protocol, userId: user?.id },
    contentType,
  );

  if (!decision.allowed || !decision.playbackSession) {
    return NextResponse.json({ ok: false, reason: decision.reason || 'playback_not_authorized' }, { status: 403 });
  }

  let playback = decision.playbackSession;
  if (productionPlaybackId) {
    const signedUrl = await createSignedPlaybackUrl(productionPlaybackId, 300).catch(() => null);
    if (!signedUrl) return NextResponse.json({ ok: false, reason: 'private_playback_unavailable' }, { status: 503 });
    playback = { ...playback, url: signedUrl };
  }

  return NextResponse.json({
    ok: true,
    contentId,
    productionId: productionId || null,
    adsRequired,
    device: { id: device, ...supportedDevices[device] },
    playback,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
