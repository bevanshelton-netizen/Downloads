import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { reconcileTicketSettlement } from './actions';

export default async function TicketSettlementAdmin({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reconciled?: string }>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const db = supabase.schema('public');
  const { data: profile } = await db.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile?.role !== 'admin') redirect('/');

  const params = await searchParams;
  const { data: settlements, error } = await db
    .from('ticket_settlements')
    .select('id,event_id,order_id,revenue_event_id,beneficiary_name,currency,gross_collected_amount,beneficiary_share_bps,available_at,created_at,financials_reconciled,status')
    .eq('status', 'pending')
    .eq('financials_reconciled', false)
    .order('created_at', { ascending: true });

  return <main>
    <section className="subHero">
      <div className="eyebrow">KORA TICKETS • FINANCIAL CONTROL</div>
      <h1>Reconcile ticket settlements.</h1>
      <p>Ticket proceeds remain held until taxes, confirmed refunds, chargebacks and provider processing costs are reconciled against a private provider settlement statement. Reconciliation calculates the beneficiary share from net receipts; event-hold release remains a separate control.</p>
    </section>
    <section className="dashMain">
      {params.error ? <div className="panel" role="alert">{params.error}</div> : null}
      {params.reconciled === '1' ? <div className="panel" role="status">Settlement financials reconciled. The event/refund hold still applies.</div> : null}
      <div className="panel">
        <h2>Awaiting financial reconciliation</h2>
        {error ? <p>{error.message}</p> : null}
        {(settlements ?? []).length ? (settlements ?? []).map(settlement => <article className="moderationItem" key={settlement.id}>
          <div className="eyebrow">PENDING • {settlement.currency}</div>
          <h3>{settlement.beneficiary_name}</h3>
          <p>Settlement: {settlement.id}</p>
          <p>Event: {settlement.event_id} • Order: {settlement.order_id}</p>
          <p>Gross collected: {settlement.currency} {Number(settlement.gross_collected_amount).toFixed(2)}</p>
          <p>Proposed beneficiary share: {(Number(settlement.beneficiary_share_bps) / 100).toFixed(2)}% of reconciled net receipts.</p>
          <p>Revenue event: {settlement.revenue_event_id}</p>
          <p>Created: {new Date(settlement.created_at).toLocaleString()} • Earliest hold expiry: {new Date(settlement.available_at).toLocaleString()}</p>
          <form action={reconcileTicketSettlement}>
            <input type="hidden" name="settlement_id" value={settlement.id}/>
            <label htmlFor={'tax-'+settlement.id}>Verified taxes (currency units)</label>
            <input id={'tax-'+settlement.id} name="tax_amount" type="number" min="0" step="0.01" defaultValue="0" required/>
            <label htmlFor={'refund-'+settlement.id}>Confirmed refunds (currency units)</label>
            <input id={'refund-'+settlement.id} name="refund_amount" type="number" min="0" step="0.01" defaultValue="0" required/>
            <label htmlFor={'chargebacks-'+settlement.id}>Confirmed chargebacks (currency units)</label>
            <input id={'chargebacks-'+settlement.id} name="chargeback_amount" type="number" min="0" step="0.01" defaultValue="0" required/>
            <label htmlFor={'fees-'+settlement.id}>Provider processing costs (currency units)</label>
            <input id={'fees-'+settlement.id} name="processing_cost" type="number" min="0" step="0.01" defaultValue="0" required/>
            <label htmlFor={'reference-'+settlement.id}>Private provider statement / evidence reference</label>
            <input id={'reference-'+settlement.id} name="reconciliation_reference" minLength={4} maxLength={512} required placeholder="Approved private evidence-store reference"/>
            <label><input type="checkbox" name="evidence_review_attested" value="yes" required/> I inspected the provider settlement evidence and confirm the tax, refund, chargeback and processing-cost figures entered above.</label>
            <button className="primary" type="submit">Record verified net reconciliation</button>
          </form>
        </article>) : <p>No ticket settlements are awaiting financial reconciliation.</p>}
      </div>
    </section>
  </main>;
}
