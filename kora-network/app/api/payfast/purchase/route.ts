import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createIkhokhaPaymentLink, getIkhokhaHostedPaylinkUrl, useIkhokha } from '@/lib/ikhokha';
import { reconcileIkhokhaPurchase } from '@/lib/ikhokha-purchase';

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });

  const body = await request.json().catch(() => null) as { productionId?: string } | null;
  if (!body?.productionId) return NextResponse.json({ error: 'Missing production' }, { status: 400 });

  const { data: production } = await supabase
    .from('productions')
    .select('id,title,slug,access_mode,purchase_price,status')
    .eq('id', body.productionId)
    .eq('status', 'published')
    .maybeSingle();

  if (!production || production.access_mode !== 'pay_per_view') {
    return NextResponse.json({ error: 'Title is not available for pay-per-view' }, { status: 409 });
  }

  const amount = Number(production.purchase_price);
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: 'Purchase price is not configured' }, { status: 409 });
  }

  // iKhokha is the only permitted payment provider. Fail before creating an
  // order so missing merchant credentials cannot leave false pending records.
  if (!useIkhokha()) {
    return NextResponse.json({ error: 'KORA iKhokha checkout is not configured.' }, { status: 503 });
  }

  const admin = createAdminClient();
  const { data: complete } = await admin.from('purchases')
    .select('id')
    .eq('user_id', user.id)
    .eq('production_id', production.id)
    .eq('status', 'complete')
    .limit(1)
    .maybeSingle();

  if (complete) return NextResponse.json({ alreadyOwned: true, redirect: `/watch/${production.slug}` });

  const { data: existingPending } = await admin.from('purchases')
    .select('id,amount,provider,provider_payment_id')
    .eq('user_id', user.id)
    .eq('production_id', production.id)
    .eq('provider', 'ikhokha')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (
    existingPending?.provider_payment_id &&
    Math.abs(Number(existingPending.amount) - amount) <= 0.01
  ) {
    try {
      if (await reconcileIkhokhaPurchase(existingPending.id)) {
        return NextResponse.json({ alreadyOwned: true, redirect: `/watch/${production.slug}` });
      }
    } catch {
      // Retain the original payment link; reconciliation can be retried safely.
    }

    return NextResponse.json({
      redirectUrl: getIkhokhaHostedPaylinkUrl(existingPending.provider_payment_id),
      paylinkId: existingPending.provider_payment_id,
      externalTransactionId: existingPending.id,
    });
  }

  const created = await admin.from('purchases').insert({
    user_id: user.id,
    production_id: production.id,
    amount,
    currency: 'ZAR',
    provider: 'ikhokha',
    status: 'pending',
  }).select('id,amount,provider,provider_payment_id').single();

  if (created.error || !created.data) {
    return NextResponse.json({ error: created.error?.message || 'Could not create purchase' }, { status: 500 });
  }

  try {
    const safeSlug = encodeURIComponent(production.slug);
    const checkout = await createIkhokhaPaymentLink({
      orderId: created.data.id,
      amount,
      description: `KORA: ${production.title}`,
      successPath: `/watch/${safeSlug}?payment=success`,
      failurePath: `/watch/${safeSlug}?payment=failed`,
      cancelPath: `/watch/${safeSlug}?payment=cancelled`,
    });

    const { data: linked, error: linkError } = await admin.from('purchases')
      .update({ provider_payment_id: checkout.paylinkId })
      .eq('id', created.data.id)
      .eq('provider', 'ikhokha')
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();

    if (linkError || !linked) {
      throw new Error('Could not bind the iKhokha payment link to this purchase');
    }

    return NextResponse.json(checkout);
  } catch (error) {
    // Do not create a second provider route or switch to another gateway.
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'iKhokha checkout unavailable',
    }, { status: 503 });
  }
}
