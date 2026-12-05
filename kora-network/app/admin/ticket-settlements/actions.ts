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

export async function reconcileTicketSettlement(formData: FormData) {
  const admin = await requireAdmin();
  const settlementId = String(formData.get('settlement_id') ?? '');
  const reference = String(formData.get('reconciliation_reference') ?? '').trim();
  const attested = String(formData.get('evidence_review_attested') ?? '') === 'yes';
  const taxRaw = String(formData.get('tax_amount') ?? '');
  const refundRaw = String(formData.get('refund_amount') ?? '');
  const chargebackRaw = String(formData.get('chargeback_amount') ?? '');
  const processingRaw = String(formData.get('processing_cost') ?? '');
  const taxAmount = Number(taxRaw);
  const refundAmount = Number(refundRaw);
  const chargebackAmount = Number(chargebackRaw);
  const processingCost = Number(processingRaw);

  if (!settlementId || reference.length < 4 || reference.length > 512 || !attested ||
      !taxRaw.trim() || !refundRaw.trim() || !chargebackRaw.trim() || !processingRaw.trim() ||
      !Number.isFinite(taxAmount) || taxAmount < 0 ||
      !Number.isFinite(refundAmount) || refundAmount < 0 ||
      !Number.isFinite(chargebackAmount) || chargebackAmount < 0 ||
      !Number.isFinite(processingCost) || processingCost < 0) {
    redirect('/admin/ticket-settlements?error=Enter%20valid%20deductions,%20evidence%20reference%20and%20review%20attestation');
  }

  const db = createAdminClient().schema('public');
  const { error } = await db.rpc('reconcile_ticket_settlement_financials', {
    p_settlement_id: settlementId,
    p_tax_amount: taxAmount,
    p_refund_amount: refundAmount,
    p_chargeback_amount: chargebackAmount,
    p_processing_cost: processingCost,
    p_reconciliation_reference: reference,
    p_reconciled_by: admin.id,
    p_evidence_review_attested: attested,
  });
  if (error) redirect('/admin/ticket-settlements?error=' + encodeURIComponent(error.message));

  revalidatePath('/admin/ticket-settlements');
  redirect('/admin/ticket-settlements?reconciled=1');
}
