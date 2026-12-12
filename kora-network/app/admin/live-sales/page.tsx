import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { reconcileLiveMarketplaceSale } from './actions';

export default async function LiveMarketplaceSalesAdmin({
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
  const { data: sales, error } = await db
    .from('live_marketplace_sales')
    .select('id,partner_page_id,agreement_id,external_order_ref,sale_category,currency,gross_collected,payment_status,occurred_at,financials_reconciled,settlement_status')
    .in('payment_status', ['collected', 'partially_refunded', 'refunded'])
    .eq('financials_reconciled', false)
    .order('occurred_at', { ascending: true });

  return <main>
    <section className="subHero">
      <div className="eyebrow">KORA LIVE • PARTNER FINANCIAL CONTROL</div>
      <h1>Reconcile partner sales.</h1>
      <p>Partner commission remains zero until a cleared provider revenue event and the signed standard marketplace agreement are matched. Reconciliation deducts taxes, refunds, chargebacks and processing costs before calculating the contractual commission and partner net.</p>
    </section>
    <section className="dashMain">
      {params.error ? <div className="panel" role="alert">{params.error}</div> : null}
      {params.reconciled === '1' ? <div className="panel" role="status">Partner sale reconciled. The commission ledger is updated; no payout has been released.</div> : null}
      <div className="panel">
        <h2>Sales awaiting reconciliation</h2>
        {error ? <p>{error.message}</p> : null}
        {(sales ?? []).length ? (sales ?? []).map(sale => <article className="moderationItem" key={sale.id}>
          <div className="eyebrow">{sale.payment_status.toUpperCase()} • {sale.currency}</div>
          <h3>{sale.sale_category.replaceAll('_', ' ')}</h3>
          <p>Sale: {sale.id}</p>
          <p>Partner page: {sale.partner_page_id} • Agreement: {sale.agreement_id ?? 'Missing agreement'}</p>
          <p>External order: {sale.external_order_ref ?? 'Not supplied'}</p>
          <p>Gross collected: {sale.currency} {Number(sale.gross_collected).toFixed(2)}</p>
          <p>Occurred: {new Date(sale.occurred_at).toLocaleString()}</p>
          <form action={reconcileLiveMarketplaceSale}>
            <input type="hidden" name="sale_id" value={sale.id}/>
            <label htmlFor={'revenue-'+sale.id}>Cleared provider revenue event ID</label>
            <input id={'revenue-'+sale.id} name="revenue_event_id" required placeholder="Revenue event UUID"/>
            <label htmlFor={'tax-'+sale.id}>Verified taxes</label>
            <input id={'tax-'+sale.id} name="taxes" type="number" min="0" step="0.01" required/>
            <label htmlFor={'refund-'+sale.id}>Confirmed refunds</label>
            <input id={'refund-'+sale.id} name="refunds" type="number" min="0" step="0.01" required/>
            <label htmlFor={'chargebacks-'+sale.id}>Confirmed chargebacks</label>
            <input id={'chargebacks-'+sale.id} name="chargebacks" type="number" min="0" step="0.01" required/>
            <label htmlFor={'fees-'+sale.id}>Provider processing costs</label>
            <input id={'fees-'+sale.id} name="processing_cost" type="number" min="0" step="0.01" required/>
            <label htmlFor={'reference-'+sale.id}>Private provider statement / evidence reference</label>
            <input id={'reference-'+sale.id} name="reconciliation_reference" minLength={4} maxLength={512} required placeholder="Approved private evidence-store reference"/>
            <label><input type="checkbox" name="evidence_review_attested" value="yes" required/> I inspected the provider settlement evidence and signed agreement and confirm the figures entered above.</label>
            <button className="primary" type="submit">Record verified net commission</button>
          </form>
        </article>) : <p>No partner sales are awaiting reconciliation.</p>}
      </div>
    </section>
  </main>;
}
