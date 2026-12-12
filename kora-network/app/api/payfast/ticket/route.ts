import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { buildTicketCheckout } from '@/lib/payfast';
import { buildIzakhonoPayCheckout, useIzakhonoPay } from '@/lib/izakhono-pay';
import { createIkhokhaPaymentLink, useIkhokha } from '@/lib/ikhokha';

export async function POST(request: Request) {
  const mode = process.env.KORA_TICKET_CHECKOUT_MODE || 'off';
  if (!['sandbox_staff', 'live'].includes(mode)) {
    return NextResponse.json({ error: 'KORA ticket checkout is not open yet' }, { status: 503 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });

  if (mode === 'sandbox_staff') {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (!profile || !['moderator', 'admin'].includes(profile.role)) {
      return NextResponse.json({ error: 'Ticket checkout is in staff-only testing' }, { status: 403 });
    }
  }

  const body = await request.json().catch(() => null) as { tierId?: string; quantity?: number; attributionCode?: string } | null;
  const quantity = Number(body?.quantity || 1);
  if (!body?.tierId || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    return NextResponse.json({ error: 'Invalid ticket selection' }, { status: 400 });
  }

  const { data: tierReference } = await supabase.from('ticket_tiers')
    .select('event_id').eq('id', body.tierId).maybeSingle();
  if (!tierReference) return NextResponse.json({ error: 'Ticket tier unavailable' }, { status: 404 });
  const { data: preflightEvent } = await supabase.from('ticket_events')
    .select('currency').eq('id', tierReference.event_id).maybeSingle();
  if (!preflightEvent) return NextResponse.json({ error: 'Ticket event unavailable' }, { status: 404 });
  if (String(preflightEvent.currency ?? '').trim().toUpperCase() !== 'ZAR') {
    return NextResponse.json({ error: 'Ticket checkout currently supports ZAR only' }, { status: 409 });
  }

  const admin = createAdminClient();
  let attribution: { postId: string; trackingCode: string } | null = null;
  const trackingCode = typeof body.attributionCode === 'string' && /^[a-f0-9]{18}$/.test(body.attributionCode)
    ? body.attributionCode
    : null;
  if (trackingCode) {
    const { data: post } = await admin.from('social_posts')
      .select('id,campaign_id').eq('tracking_code', trackingCode).eq('status', 'published').maybeSingle();
    if (post) {
      const { data: campaign } = await admin.from('social_campaigns')
        .select('event_id,status').eq('id', post.campaign_id).eq('status', 'active')
        .eq('event_id', tierReference.event_id).maybeSingle();
      if (campaign) attribution = { postId: post.id, trackingCode };
    }
  }

  const directIkhokha = mode === 'live' && useIkhokha();
  if (mode === 'live') {
    if (directIkhokha) {
      if (process.env.KORA_TICKET_LIVE_APPROVED !== 'true' || process.env.KORA_IKHOKHA_TICKET_LIVE_APPROVED !== 'true') {
        return NextResponse.json({ error: 'Live iKhokha ticket payments are not approved' }, { status: 503 });
      }
    } else if (useIzakhonoPay()) {
      if (process.env.KORA_IZAKHONO_PAY_LIVE_APPROVED !== 'true') {
        return NextResponse.json({ error: 'IZAKHONO PAY live ticket payments are not approved' }, { status: 503 });
      }
    } else if (process.env.PAYFAST_SANDBOX !== 'false' || process.env.KORA_TICKET_LIVE_APPROVED !== 'true') {
      return NextResponse.json({ error: 'Live ticket payments are not approved' }, { status: 503 });
    }
  }

  const paymentProvider = directIkhokha ? 'ikhokha' : 'payfast';
  const reserved = await supabase.rpc('reserve_ticket_order', { p_tier_id: body.tierId, p_quantity: quantity, p_provider: paymentProvider });
  if (reserved.error || !reserved.data) {
    return NextResponse.json({ error: reserved.error?.message || 'Reservation failed' }, { status: 409 });
  }

  const { data: order } = await admin.from('ticket_orders')
    .select('id,total_amount,event_id,tier_id')
    .eq('id', reserved.data)
    .single();
  if (!order) {
    await admin.rpc('release_ticket_order', { p_order_id: reserved.data, p_status: 'cancelled' });
    return NextResponse.json({ error: 'Order unavailable' }, { status: 500 });
  }
  if (attribution) {
    const { data: attributed, error: attributionError } = await admin.from('ticket_orders')
      .update({ social_post_id: attribution.postId, attribution_tracking_code: attribution.trackingCode, attribution_captured_at: new Date().toISOString() })
      .eq('id', order.id).eq('status', 'pending').select('id').maybeSingle();
    if (attributionError || !attributed) {
      await admin.rpc('release_ticket_order', { p_order_id: order.id, p_status: 'cancelled' });
      return NextResponse.json({ error: 'Could not record the KORA referral attribution' }, { status: 500 });
    }
  }

  const [{ data: event }, { data: tier }] = await Promise.all([
    admin.from('ticket_events').select('title,slug').eq('id', order.event_id).single(),
    admin.from('ticket_tiers').select('name').eq('id', order.tier_id).single(),
  ]);
  if (!event || !tier) {
    await admin.rpc('release_ticket_order', { p_order_id: order.id, p_status: 'cancelled' });
    return NextResponse.json({ error: 'Event unavailable' }, { status: 409 });
  }

  try {
    const title = `${event.title} — ${tier.name}`;
    if (directIkhokha) {
      const safeSlug = encodeURIComponent(event.slug);
      const checkout = await createIkhokhaPaymentLink({
        orderId: order.id,
        amount: Number(order.total_amount),
        description: `KORA Ticket: ${title}`,
        successPath: `/tickets/${safeSlug}?payment=success`,
        failurePath: `/tickets/${safeSlug}?payment=failed`,
        cancelPath: `/tickets/${safeSlug}?payment=cancelled`,
        kind: 'ticket',
      });
      const { data: linked, error: linkError } = await admin.from('ticket_orders')
        .update({ provider_payment_id: checkout.paylinkId })
        .eq('id', order.id)
        .eq('provider', 'ikhokha')
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();
      if (linkError || !linked) throw new Error('Could not bind the iKhokha payment link to this ticket order');
      return NextResponse.json(checkout);
    }
    if (useIzakhonoPay()) {
      const safeSlug = encodeURIComponent(event.slug);
      return NextResponse.json(await buildIzakhonoPayCheckout({
        orderId: order.id,
        email: user.email,
        amount: Number(order.total_amount),
        description: `KORA Ticket: ${title}`,
        kind: 'ticket',
        returnPath: `/tickets/${safeSlug}?payment=success`,
        cancelPath: `/tickets/${safeSlug}?payment=cancelled`,
        metadata: { event_slug: event.slug, tier_id: order.tier_id, quantity },
      }));
    }
    return NextResponse.json(buildTicketCheckout({
      orderId: order.id,
      email: user.email,
      eventSlug: event.slug,
      title,
      amount: Number(order.total_amount),
    }));
  } catch (error) {
    await admin.rpc('release_ticket_order', { p_order_id: order.id, p_status: 'cancelled' });
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Checkout unavailable' }, { status: 500 });
  }
}
