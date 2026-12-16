'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: profile } = await supabase.schema('public')
    .from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile?.role !== 'admin') redirect('/');
  return user;
}

export async function reconcileLiveMarketplaceSale(formData: FormData) {
  const admin = await requireAdmin();
  const saleId = String(formData.get('sale_id') ?? '');
  const revenueEventId = String(formData.get('revenue_event_id') ?? '').trim();
  const reference = String(formData.get('reconciliation_reference') ?? '').trim();
  const attested = String(formData.get('evidence_review_attested') ?? '') === 'yes';
  const taxesRaw = String(formData.get('taxes') ?? '');
  const refundsRaw = String(formData.get('refunds') ?? '');
  const chargebacksRaw = String(formData.get('chargebacks') ?? '');
  const processingRaw = String(formData.get('processing_cost') ?? '');
  const taxes = Number(taxesRaw);
  const refunds = Number(refundsRaw);
  const chargebacks = Number(chargebacksRaw);
  const processingCost = Number(processingRaw);

  if (!saleId || !revenueEventId || reference.length < 4 || reference.length > 512 || !attested ||
      !taxesRaw.trim() || !refundsRaw.trim() || !chargebacksRaw.trim() || !processingRaw.trim() ||
      !Number.isFinite(taxes) || taxes < 0 ||
      !Number.isFinite(refunds) || refunds < 0 ||
      !Number.isFinite(chargebacks) || chargebacks < 0 ||
      !Number.isFinite(processingCost) || processingCost < 0) {
    redirect('/admin/live-sales?error=Enter%20valid%20deductions,%20revenue%20event,%20evidence%20reference%20and%20review%20attestation');
  }

  const db = createAdminClient().schema('public');
  const { error } = await db.rpc('reconcile_live_marketplace_sale_financials', {
    p_sale_id: saleId,
    p_taxes: taxes,
    p_refunds: refunds,
    p_chargebacks: chargebacks,
    p_processing_cost: processingCost,
    p_revenue_event_id: revenueEventId,
    p_reconciliation_reference: reference,
    p_reconciled_by: admin.id,
    p_evidence_review_attested: attested,
  });
  if (error) redirect('/admin/live-sales?error=' + encodeURIComponent(error.message));

  revalidatePath('/admin/live-sales');
  redirect('/admin/live-sales?reconciled=1');
}
