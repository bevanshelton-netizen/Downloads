import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';
import { getIkhokhaPaymentStatus } from '@/lib/ikhokha';

export async function reconcileIkhokhaTicketOrder(orderId: string) {
  const admin = createAdminClient();
  const { data: order, error: lookupError } = await admin
    .from('ticket_orders')
    .select('id,total_amount,currency,status,provider,provider_payment_id')
    .eq('id', orderId)
    .eq('provider', 'ikhokha')
    .maybeSingle();

  if (lookupError) throw new Error('Could not load iKhokha ticket order');
  if (!order) return false;
  if (order.status === 'complete') return true;
  if (order.status !== 'pending' || !order.provider_payment_id) return false;

  const status = await getIkhokhaPaymentStatus(order.provider_payment_id);
  if (status.status !== 'PAID') return false;

  const expectedCents = Math.round(Number(order.total_amount) * 100);
  if (!Number.isFinite(expectedCents) || expectedCents <= 0) {
    throw new Error('Stored ticket amount is invalid');
  }
  if (Number(status.amount) !== expectedCents) {
    throw new Error('iKhokha ticket payment amount mismatch');
  }

  const { error: completionError } = await admin.rpc('complete_ikhokha_ticket_order', {
    p_order_id: order.id,
    p_provider_payment_id: order.provider_payment_id,
    p_amount: Number(order.total_amount),
  });
  if (completionError) throw new Error('Could not complete iKhokha ticket order');

  const { data: completed, error: verifyError } = await admin
    .from('ticket_orders')
    .select('id,status,provider_payment_id')
    .eq('id', order.id)
    .eq('provider', 'ikhokha')
    .eq('status', 'complete')
    .eq('provider_payment_id', order.provider_payment_id)
    .maybeSingle();

  if (verifyError) throw new Error('Could not verify completed iKhokha ticket order');
  return Boolean(completed);
}
