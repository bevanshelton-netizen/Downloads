import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createContractor, reviewContractor, createServiceRequest, createWorkOrderQuote, approveWorkOrderQuote, updateWorkOrderStatus, recordVerifiedDeposit, recordContractorInvoice, recordContractorPayment, recordPayerPayment } from './actions';

const money = (value: unknown) => 'R' + Number(value ?? 0).toLocaleString('en-ZA',{minimumFractionDigits:2,maximumFractionDigits:2});
const date = (value: string | null) => value ? new Date(value).toLocaleDateString('en-ZA') : 'Not set';

export default async function ProductionServicesDesk({ searchParams }: { searchParams: Promise<{error?:string;notice?:string}> }) {
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) redirect('/login');
  const {data:profile}=await supabase.from('profiles').select('role').eq('id',user.id).maybeSingle();
  if(profile?.role!=='admin') redirect('/');
  const params=await searchParams;
  const admin=createAdminClient();
  const [{data:contractors},{data:requests},{data:orders},{data:paymentRecords}] = await Promise.all([
    admin.from('production_contractors').select('id,legal_name,trading_name,contact_name,email,service_categories,status,verification_status,verification_reference,agreement_reference,insurance_status,tax_status,created_at').order('created_at',{ascending:false}).limit(100),
    admin.from('production_service_requests').select('id,request_number,platform_brand,requester_type,requester_name,requester_organisation,originating_partner,end_client_name,project_name,scope_description,payer_type,payer_name,status,created_at').order('created_at',{ascending:false}).limit(100),
    admin.from('production_work_orders').select('id,work_order_number,request_id,contractor_id,total_amount,deposit_required,fee_amount,expenses_amount,vat_amount,payer_name,status,approval_reference,status_reference,created_at').order('created_at',{ascending:false}).limit(100),
    admin.from('production_payment_records').select('id,work_order_id,direction,entry_type,amount,payment_reference,status').order('created_at',{ascending:false}).limit(500)
  ]);
  const approved=(contractors??[]).filter(c=>c.status==='approved'&&c.verification_status==='verified');
  const requestById=new Map((requests??[]).map(r=>[r.id,r]));
  const contractorById=new Map((contractors??[]).map(c=>[c.id,c]));
  const paymentsByOrder=new Map<string, {direction:string;entry_type:string;amount:number;payment_reference:string}[]>();
  for(const record of paymentRecords??[]){const current=paymentsByOrder.get(record.work_order_id)??[];current.push({direction:record.direction,entry_type:record.entry_type,amount:Number(record.amount),payment_reference:record.payment_reference});paymentsByOrder.set(record.work_order_id,current);}
  return (
    <main>
      <section className="subHero"><div className="eyebrow">KORA + YHVH OPERATIONS</div><h1>Production Services Desk</h1><p>One approved contractor network. Separate creator, production-partner and direct-client engagements. Every quote has a named payer and written approval trail.</p></section>
      <section className="dashMain">
        {params.error ? <div className="panel"><strong>{params.error}</strong></div> : null}
        {params.notice ? <div className="panel"><strong>{params.notice}</strong></div> : null}
        <div className="grid three">
          <article className="panel"><span className="eyebrow">CONTRACTORS</span><h2>{(contractors??[]).length}</h2><p>Registered contractors</p><small>{approved.length} verified and approved for quoting</small></article>
          <article className="panel"><span className="eyebrow">SERVICE REQUESTS</span><h2>{(requests??[]).length}</h2><p>Creator, partner and client requests</p></article>
          <article className="panel"><span className="eyebrow">WORK ORDERS</span><h2>{(orders??[]).length}</h2><p>Quotes, approvals and bookings</p></article>
        </div>
        <div className="grid two">
          <form action={createContractor} className="panel formPanel">
            <h2>Register contractor</h2>
            <p>New contractors remain pending until identity, capacity, rates and relevant compliance are checked.</p>
            <label>Legal name<input name="legal_name" required maxLength={180}/></label>
            <label>Trading name<input name="trading_name" maxLength={180}/></label>
            <label>Entity type<select name="entity_type"><option value="individual">Individual</option><option value="company">Company</option><option value="close_corporation">Close corporation</option><option value="other">Other</option></select></label>
            <label>Contact person<input name="contact_name" required maxLength={120}/></label>
            <label>Email<input name="email" type="email" required maxLength={180}/></label>
            <label>Phone<input name="phone" maxLength={60}/></label>
            <label>Location<input name="location" maxLength={180}/></label>
            <label>Service categories (comma separated)<input name="service_categories" placeholder="Videography, editing, sound, lighting" required/></label>
            <label>Portfolio URL<input name="portfolio_url" type="url" placeholder="https://"/></label>
            <label>Capabilities and experience<textarea name="capabilities" rows={3}/></label>
            <label>Equipment and technical capacity<textarea name="equipment" rows={3}/></label>
            <label>Indicative rate card / standard rates<textarea name="rate_card_notes" rows={2} placeholder="e.g. camera operator day rate, editing per minute, livestream package"/></label>
            <label>Insurance status<select name="insurance_status"><option value="not_confirmed">Not confirmed</option><option value="provided">Provided</option><option value="not_applicable">Not applicable</option><option value="expired">Expired</option></select></label>
            <label>Tax status<select name="tax_status"><option value="not_confirmed">Not confirmed</option><option value="provided">Provided</option><option value="not_applicable">Not applicable</option><option value="review_required">Review required</option></select></label>
            <button className="primary">Register for verification</button>
          </form>
          <form action={createServiceRequest} className="panel formPanel">
            <h2>Create service request</h2>
            <p>Every request is assigned to one payer before a quotation can be issued.</p>
            <label>Platform<select name="platform_brand"><option value="kora">KORA</option><option value="yhvh">YHVH Gospel TV</option></select></label>
            <label>Requester category<select name="requester_type"><option value="creator">Creator</option><option value="production_partner">Production partner</option><option value="direct_client">Direct client</option><option value="platform">KORA/YHVH platform</option></select></label>
            <label>Requester name<input name="requester_name" required/></label>
            <label>Requester organisation<input name="requester_organisation"/></label>
            <label>Originating production partner<input name="originating_partner" placeholder="Diamond Eye / Ethos / Other"/></label>
            <label>End client<input name="end_client_name"/></label>
            <label>Project name<input name="project_name" required/></label>
            <label>Service categories<input name="service_categories" placeholder="Camera, editing, livestream"/></label>
            <label>Scope of work<textarea name="scope_description" rows={4} required/></label>
            <label>Deliverables<textarea name="deliverables" rows={2}/></label>
            <label>Location<input name="location"/></label>
            <label>Estimated budget (ZAR)<input name="estimated_budget" type="number" min="0" step="0.01"/></label>
            <label>Responsible payer type<select name="payer_type"><option value="creator">Creator</option><option value="production_partner">Production partner</option><option value="direct_client">Direct client</option><option value="kora">KORA</option><option value="yhvh">YHVH Gospel TV</option></select></label>
            <label>Responsible payer legal/trading name<input name="payer_name" required/></label>
            <button className="primary">Create service request</button>
          </form>
        </div>
        <form action={createWorkOrderQuote} className="panel formPanel">
          <h2>Issue contractor quotation</h2>
          <p>Only verified, approved contractors can be quoted. Issuing a quote does not authorise work to start.</p>
          <label>Service request<select name="request_id" required><option value="">Choose request</option>{(requests??[]).filter(r=>!['cancelled','accepted'].includes(r.status)).map(r=><option key={r.id} value={r.id}>{r.request_number} • {r.project_name} • {r.payer_name}</option>)}</select></label>
          <label>Approved contractor<select name="contractor_id" required><option value="">Choose contractor</option>{approved.map(c=><option key={c.id} value={c.id}>{c.trading_name||c.legal_name} — {c.service_categories.join(', ')}</option>)}</select></label>
          <label>Service scope<textarea name="service_scope" rows={3} required/></label>
          <label>Deliverables<textarea name="deliverables" rows={2}/></label>
          <div className="grid three">
            <label>Contractor fee (ZAR)<input name="fee_amount" type="number" min="0" step="0.01" required defaultValue="0"/></label>
            <label>Approved expenses (ZAR)<input name="expenses_amount" type="number" min="0" step="0.01" defaultValue="0"/></label>
            <label>Coordination fee (ZAR)<input name="coordination_fee" type="number" min="0" step="0.01" defaultValue="0"/></label>
            <label>VAT (ZAR)<input name="vat_amount" type="number" min="0" step="0.01" defaultValue="0"/></label>
            <label>Deposit required (ZAR)<input name="deposit_required" type="number" min="0" step="0.01" defaultValue="0"/></label>
          </div>
          <label>Payment terms<input name="payment_terms" placeholder="e.g. deposit before booking; balance on acceptance"/></label>
          <label>IP and content rights<textarea name="ip_terms" rows={2}/></label>
          <label>Cancellation terms<textarea name="cancellation_terms" rows={2}/></label>
          <button className="primary">Issue quotation for written approval</button>
        </form>
        <section className="panel">
          <h2>Contractor register</h2>
          {(contractors??[]).length ? <div className="tableWrap"><table><thead><tr><th>Contractor</th><th>Services</th><th>Verification</th><th>Insurance / tax</th><th>Status and review</th><th>Registered</th></tr></thead><tbody>{(contractors??[]).map(c=><tr key={c.id}><td><strong>{c.trading_name||c.legal_name}</strong><br/><small>{c.contact_name} • {c.email}</small></td><td>{c.service_categories.join(', ')}</td><td>{c.verification_status}</td><td>{c.status}</td><td><form action={reviewContractor}><input type="hidden" name="contractor_id" value={c.id}/><label>Verification<select name="verification_status" defaultValue={c.verification_status}><option value="pending">Pending</option><option value="in_review">In review</option><option value="verified">Verified</option><option value="rejected">Rejected</option></select></label><label>Status<select name="status" defaultValue={c.status}><option value="pending">Pending</option><option value="approved">Approved</option><option value="suspended">Suspended</option><option value="archived">Archived</option></select></label><label>Verification reference<input name="verification_reference" defaultValue={c.verification_reference||''} placeholder="Document / check reference"/></label><button className="secondary">Save review</button></form></td><td>{date(c.created_at)}</td></tr>)}</tbody></table></div> : <p>No contractors registered yet.</p>}
        </section>
        <section className="panel">
          <h2>Service requests</h2>
          {(requests??[]).length ? <div className="tableWrap"><table><thead><tr><th>Reference / project</th><th>Platform / requester</th><th>Origin / end client</th><th>Payer</th><th>Status</th></tr></thead><tbody>{(requests??[]).map(r=><tr key={r.id}><td><strong>{r.request_number}</strong><br/>{r.project_name}<br/><small>{r.scope_description}</small></td><td>{r.platform_brand.toUpperCase()} / {r.requester_type}<br/>{r.requester_name}</td><td>{r.originating_partner||'Direct'}<br/>{r.end_client_name||'Not specified'}</td><td>{r.payer_type}<br/>{r.payer_name}</td><td>{r.status}</td></tr>)}</tbody></table></div> : <p>No service requests yet.</p>}
        </section>
        <section className="panel">
          <h2>Quotes and work orders</h2>
          {(orders??[]).length ? (orders??[]).map(o=>{
            const request=requestById.get(o.request_id);
            const contractor=contractorById.get(o.contractor_id);
            return <article className="moderationItem" key={o.id}>
              <div><strong>{o.work_order_number}</strong><p>{request?.project_name||'Project'} • {contractor?.trading_name||contractor?.legal_name||'Contractor'}</p><p>{money(o.total_amount)} total • deposit {money(o.deposit_required)} • payer {o.payer_name}</p><small>Status: {o.status}</small>{(()=>{const entries=paymentsByOrder.get(o.id)??[];const deposits=entries.filter(x=>x.direction==='incoming'&&['deposit','payment'].includes(x.entry_type)).reduce((s,x)=>s+x.amount,0);const invoices=entries.filter(x=>x.direction==='outgoing'&&x.entry_type==='invoice').reduce((s,x)=>s+x.amount,0);const paid=entries.filter(x=>x.direction==='outgoing'&&x.entry_type==='payment').reduce((s,x)=>s+x.amount,0);return <p><small>Customer receipts: {money(deposits)} • Contractor invoices: {money(invoices)} • Contractor paid: {money(paid)} • Contractor balance: {money(Math.max(0,invoices-paid))}</small></p>})()}</div>
              {o.status==='quoted' ? <form action={approveWorkOrderQuote}><input type="hidden" name="work_order_id" value={o.id}/><label>Written approval reference<input name="approval_reference" required placeholder="Signed quote / email reference"/></label><button className="primary">Record written approval</button></form> : null}
              {(['approved','booked','in_progress','delivered','disputed'].includes(o.status)) ? <form action={updateWorkOrderStatus}><input type="hidden" name="work_order_id" value={o.id}/><label>Next status<select name="next_status" required>{(o.status==='approved'?['cancelled','disputed']:o.status==='booked'?['in_progress','cancelled','disputed']:o.status==='in_progress'?['delivered','cancelled','disputed']:o.status==='delivered'?['accepted','disputed']:['in_progress','cancelled','accepted']).map(s=><option key={s} value={s}>{s}</option>)}</select></label><label>Delivery / acceptance / cancellation reference<input name="status_reference" required placeholder="Client sign-off / delivery reference"/></label><button className="secondary">Update work-order status</button></form> : null}
              {(['booked','in_progress','delivered','accepted'].includes(o.status)) ? <><form action={recordPayerPayment}><input type="hidden" name="work_order_id" value={o.id}/><label>Incoming customer payment amount<input name="amount" type="number" min="0.01" step="0.01" required/></label><label>Customer payment reference<input name="payment_reference" required/></label><label>Receipt evidence reference<input name="evidence_reference" placeholder="Bank receipt / payment proof"/></label><button className="secondary">Record customer payment</button></form><form action={recordContractorInvoice}><input type="hidden" name="work_order_id" value={o.id}/><label>Verified contractor invoice amount<input name="amount" type="number" min="0.01" step="0.01" required/></label><label>Invoice number/reference<input name="invoice_reference" required/></label><label>Invoice evidence reference<input name="evidence_reference" placeholder="Invoice file / accounting reference"/></label><button className="secondary">Record contractor invoice</button></form><form action={recordContractorPayment}><input type="hidden" name="work_order_id" value={o.id}/><label>Contractor payment amount<input name="amount" type="number" min="0.01" step="0.01" required/></label><label>Payment reference<input name="payment_reference" required/></label><label>Payment evidence reference<input name="evidence_reference" placeholder="Bank proof / payment reference"/></label><button className="secondary">Record contractor payment</button></form></> : null}
              {o.status==='approved' ? <form action={recordVerifiedDeposit}><input type="hidden" name="work_order_id" value={o.id}/><label>Verified deposit amount<input name="amount" type="number" min="0.01" step="0.01" required/></label><label>Payment reference<input name="payment_reference" required/></label><label>Evidence reference<input name="evidence_reference" placeholder="Receipt / bank reference"/></label><button className="primary">Record verified deposit</button></form> : null}
            </article>;
          }) : <p>No quotes or work orders yet.</p>}
        </section>
        <p><small>Internal control only. Contractor onboarding, verification, quotes, payer acceptance and deposit reconciliation must be completed before production is booked. This screen does not process payments and does not alter creator 90/10 revenue allocation or production-partner commissions.</small></p>
      </section>
    </main>
  );
}
