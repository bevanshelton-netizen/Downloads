'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile?.role !== 'admin') redirect('/');
  return user.id;
}

function clean(value: FormDataEntryValue | null, max = 1000) {
  return String(value ?? '').trim().slice(0,max);
}

function money(value: FormDataEntryValue | null) {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100000000) throw new Error('Invalid amount.');
  return Math.round(amount * 100) / 100;
}

async function audit(admin: ReturnType<typeof createAdminClient>, actor: string, entityType: string, entityId: string, action: string, details: Record<string, unknown> = {}) {
  await admin.from('production_service_audit_events').insert({
    actor_user_id: actor, entity_type: entityType, entity_id: entityId, action, details
  });
}

export async function createContractor(formData: FormData) {
  const actor = await requireAdmin();
  const legalName = clean(formData.get('legal_name'),180);
  const contactName = clean(formData.get('contact_name'),120);
  const email = clean(formData.get('email'),180).toLowerCase();
  const categories = clean(formData.get('service_categories'),500).split(',').map(x=>x.trim()).filter(Boolean).slice(0,20);
  if (!legalName || !contactName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !categories.length) {
    redirect('/admin/production-services?error=Complete%20the%20contractor%20name%2C%20contact%2C%20valid%20email%20and%20service%20categories');
  }
  const admin = createAdminClient();
  const { data, error } = await admin.from('production_contractors').insert({
    legal_name: legalName,
    trading_name: clean(formData.get('trading_name'),180) || null,
    entity_type: clean(formData.get('entity_type'),40) || 'individual',
    contact_name: contactName,
    email,
    phone: clean(formData.get('phone'),60) || null,
    location: clean(formData.get('location'),180) || null,
    service_categories: categories,
    portfolio_url: clean(formData.get('portfolio_url'),500) || null,
    capabilities: clean(formData.get('capabilities'),2000) || null,
    equipment: clean(formData.get('equipment'),2000) || null,
    rate_card: clean(formData.get('rate_card_notes'),1500) ? { notes: clean(formData.get('rate_card_notes'),1500) } : {},
    insurance_status: clean(formData.get('insurance_status'),40) || 'not_confirmed',
    tax_status: clean(formData.get('tax_status'),40) || 'not_confirmed',
    created_by: actor
  }).select('id').single();
  if (error || !data) redirect('/admin/production-services?error=' + encodeURIComponent(error?.message ?? 'Could not register contractor'));
  await audit(admin,actor,'contractor',data.id,'contractor_registered',{status:'pending',service_categories:categories});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice=Contractor%20registered%20for%20verification');
}


export async function reviewContractor(formData: FormData) {
  const actor=await requireAdmin();
  const id=clean(formData.get('contractor_id'),80);
  const status=clean(formData.get('status'),30);
  const verification=clean(formData.get('verification_status'),30);
  const reference=clean(formData.get('verification_reference'),500);
  const agreementReference=clean(formData.get('agreement_reference'),500);
  const insurance=clean(formData.get('insurance_status'),40) || 'not_confirmed';
  const tax=clean(formData.get('tax_status'),40) || 'not_confirmed';
  if(!id || !['pending','approved','suspended','archived'].includes(status) ||
     !['pending','in_review','verified','rejected'].includes(verification)) {
    redirect('/admin/production-services?error=Invalid%20contractor%20review');
  }
  if(status==='approved' && (verification!=='verified' || !reference || !agreementReference)) {
    redirect('/admin/production-services?error=Approval%20requires%20verified%20checks%2C%20a%20verification%20reference%20and%20a%20signed%20contractor%20agreement');
  }
  const admin=createAdminClient();
  const {error}=await admin.from('production_contractors').update({
    status,verification_status:verification,verification_reference:reference||null,
    agreement_reference:agreementReference||null,agreement_signed_at:agreementReference?new Date().toISOString():null,
    insurance_status:insurance,tax_status:tax
  }).eq('id',id);
  if(error) redirect('/admin/production-services?error='+encodeURIComponent(error.message));
  await audit(admin,actor,'contractor',id,'contractor_reviewed',{status,verification_status:verification,verification_reference:reference,agreement_reference:agreementReference,insurance_status:insurance,tax_status:tax});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice=Contractor%20review%20saved');
}

export async function createServiceRequest(formData: FormData) {
  const actor = await requireAdmin();
  const platform = clean(formData.get('platform_brand'),20);
  const requesterType = clean(formData.get('requester_type'),40);
  const requesterName = clean(formData.get('requester_name'),180);
  const projectName = clean(formData.get('project_name'),180);
  const scope = clean(formData.get('scope_description'),4000);
  const payerType = clean(formData.get('payer_type'),40);
  const payerName = clean(formData.get('payer_name'),180);
  if (!['kora','yhvh'].includes(platform) || !['creator','production_partner','direct_client','platform'].includes(requesterType) ||
      !['creator','production_partner','direct_client','kora','yhvh'].includes(payerType) || !requesterName || !projectName || !scope || !payerName) {
    redirect('/admin/production-services?error=Complete%20the%20request%20and%20payer%20details');
  }
  const admin = createAdminClient();
  const categories = clean(formData.get('service_categories'),500).split(',').map(x=>x.trim()).filter(Boolean).slice(0,20);
  const { data, error } = await admin.from('production_service_requests').insert({
    platform_brand:platform, requester_type:requesterType, requester_name:requesterName,
    requester_organisation:clean(formData.get('requester_organisation'),180) || null,
    originating_partner:clean(formData.get('originating_partner'),180) || null,
    end_client_name:clean(formData.get('end_client_name'),180) || null,
    project_name:projectName, service_categories:categories, scope_description:scope,
    deliverables:clean(formData.get('deliverables'),3000) || null,
    location:clean(formData.get('location'),180) || null,
    estimated_budget:clean(formData.get('estimated_budget'),40) ? money(formData.get('estimated_budget')) : null,
    payer_type:payerType,payer_name:payerName,status:'submitted',created_by:actor
  }).select('id,request_number').single();
  if (error || !data) redirect('/admin/production-services?error=' + encodeURIComponent(error?.message ?? 'Could not create request'));
  await audit(admin,actor,'request',data.id,'service_request_created',{request_number:data.request_number,platform_brand:platform,requester_type:requesterType,payer_type:payerType});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice=' + encodeURIComponent('Request ' + data.request_number + ' created'));
}

export async function createWorkOrderQuote(formData: FormData) {
  const actor = await requireAdmin();
  const requestId = clean(formData.get('request_id'),80);
  const contractorId = clean(formData.get('contractor_id'),80);
  const scope = clean(formData.get('service_scope'),4000);
  if (!requestId || !contractorId || !scope) redirect('/admin/production-services?error=Choose%20a%20request%2C%20approved%20contractor%20and%20scope');
  let fee, expenses, coordination, vat, deposit;
  try {
    fee=money(formData.get('fee_amount')); expenses=money(formData.get('expenses_amount'));
    coordination=money(formData.get('coordination_fee')); vat=money(formData.get('vat_amount'));
    deposit=money(formData.get('deposit_required'));
  } catch { redirect('/admin/production-services?error=One%20or%20more%20amounts%20are%20invalid'); }
  if (deposit > fee+expenses+coordination+vat) redirect('/admin/production-services?error=Deposit%20cannot%20exceed%20the%20quoted%20total');
  const admin=createAdminClient();
  const [{data:request},{data:contractor}] = await Promise.all([
    admin.from('production_service_requests').select('id,request_number,payer_type,payer_name,status').eq('id',requestId).maybeSingle(),
    admin.from('production_contractors').select('id,legal_name,trading_name,status,verification_status').eq('id',contractorId).maybeSingle()
  ]);
  if (!request || !contractor || contractor.status!=='approved' || contractor.verification_status!=='verified') {
    redirect('/admin/production-services?error=Only%20verified%20and%20approved%20contractors%20can%20be%20quoted');
  }
  const {data,error}=await admin.from('production_work_orders').insert({
    request_id:requestId,contractor_id:contractorId,service_scope:scope,
    deliverables:clean(formData.get('deliverables'),3000) || null,
    fee_amount:fee,expenses_amount:expenses,coordination_fee:coordination,vat_amount:vat,
    deposit_required:deposit,payer_type:request.payer_type,payer_name:request.payer_name,
    payment_terms:clean(formData.get('payment_terms'),1000) || null,
    intellectual_property_terms:clean(formData.get('ip_terms'),2000) || null,
    cancellation_terms:clean(formData.get('cancellation_terms'),1500) || null,
    status:'quoted',created_by:actor
  }).select('id,work_order_number').single();
  if(error || !data) redirect('/admin/production-services?error='+encodeURIComponent(error?.message ?? 'Could not create quote'));
  await admin.from('production_service_requests').update({status:'quoted'}).eq('id',requestId);
  await audit(admin,actor,'work_order',data.id,'quote_issued',{work_order_number:data.work_order_number,request_number:request.request_number,contractor:contractor.trading_name||contractor.legal_name});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice='+encodeURIComponent('Quote '+data.work_order_number+' issued for approval'));
}

export async function approveWorkOrderQuote(formData: FormData) {
  const actor=await requireAdmin();
  const id=clean(formData.get('work_order_id'),80);
  const reference=clean(formData.get('approval_reference'),300);
  if(!id || !reference) redirect('/admin/production-services?error=Written%20approval%20reference%20is%20required');
  const admin=createAdminClient();
  const {data:quote}=await admin.from('production_work_orders').select('id,request_id,work_order_number,deposit_required').eq('id',id).eq('status','quoted').maybeSingle();
  if(!quote) redirect('/admin/production-services?error=Quote%20not%20found%20or%20no%20longer%20awaiting%20approval');
  const nextStatus=Number(quote.deposit_required)===0?'booked':'approved';
  const {data,error}=await admin.from('production_work_orders').update({
    status:nextStatus,approval_reference:reference,approved_by:actor,approved_at:new Date().toISOString()
  }).eq('id',id).eq('status','quoted').select('id,request_id,work_order_number').maybeSingle();
  if(error || !data) redirect('/admin/production-services?error='+encodeURIComponent(error?.message ?? 'Quote approval failed'));
  await admin.from('production_service_requests').update({status:nextStatus}).eq('id',data.request_id);
  await audit(admin,actor,'work_order',data.id,'quote_approved',{work_order_number:data.work_order_number,approval_reference:reference,next_status:nextStatus});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice='+encodeURIComponent(nextStatus==='booked'?'Quote approved; no deposit was required, so the work order is booked':'Quote approved. Booking remains blocked until the required deposit is verified.'));
}




export async function recordPayerPayment(formData: FormData) {
  const actor=await requireAdmin();
  const id=clean(formData.get('work_order_id'),80);
  const reference=clean(formData.get('payment_reference'),180);
  const evidence=clean(formData.get('evidence_reference'),500);
  let amount=0;
  try { amount=money(formData.get('amount')); } catch { redirect('/admin/production-services?error=Invalid%20customer%20payment%20amount'); }
  if(!id || !reference || amount<=0) redirect('/admin/production-services?error=Customer%20payment%20amount%20and%20reference%20are%20required');
  const admin=createAdminClient();
  const {data:order}=await admin.from('production_work_orders').select('id,work_order_number,status,total_amount').eq('id',id).maybeSingle();
  if(!order || !['booked','in_progress','delivered','accepted'].includes(order.status)) redirect('/admin/production-services?error=Customer%20payments%20require%20an%20active%20work%20order');
  const {data:receipts}=await admin.from('production_payment_records').select('amount').eq('work_order_id',id).eq('direction','incoming').in('entry_type',['deposit','payment']).eq('status','verified');
  const received=(receipts??[]).reduce((sum,row)=>sum+Number(row.amount),0);
  if(received+amount>Number(order.total_amount)) redirect('/admin/production-services?error=Customer%20payment%20would%20exceed%20the%20approved%20work-order%20total');
  const {error}=await admin.from('production_payment_records').insert({
    work_order_id:id,direction:'incoming',entry_type:'payment',amount,currency:'ZAR',
    payment_reference:reference,evidence_reference:evidence||null,status:'verified',
    recorded_by:actor,verified_by:actor,verified_at:new Date().toISOString()
  });
  if(error) redirect('/admin/production-services?error='+encodeURIComponent(error.message));
  await audit(admin,actor,'work_order',id,'payer_payment_verified',{work_order_number:order.work_order_number,payment_reference:reference,amount,total_received:received+amount,total_amount:order.total_amount});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice='+encodeURIComponent('Customer payment '+reference+' recorded'));
}

export async function recordContractorInvoice(formData: FormData) {
  const actor=await requireAdmin();
  const id=clean(formData.get('work_order_id'),80);
  const reference=clean(formData.get('invoice_reference'),180);
  const evidence=clean(formData.get('evidence_reference'),500);
  let amount=0;
  try { amount=money(formData.get('amount')); } catch { redirect('/admin/production-services?error=Invalid%20contractor%20invoice%20amount'); }
  if(!id || !reference || amount<=0) redirect('/admin/production-services?error=Contractor%20invoice%20amount%20and%20invoice%20reference%20are%20required');
  const admin=createAdminClient();
  const {data:order}=await admin.from('production_work_orders').select('id,work_order_number,status,fee_amount,expenses_amount,vat_amount').eq('id',id).maybeSingle();
  if(!order || !['booked','in_progress','delivered','accepted'].includes(order.status)) redirect('/admin/production-services?error=Contractor%20invoices%20can%20only%20be%20recorded%20against%20active%20work%20orders');
  const {data:invoices}=await admin.from('production_payment_records').select('amount').eq('work_order_id',id).eq('direction','outgoing').eq('entry_type','invoice').eq('status','verified');
  const invoiced=(invoices??[]).reduce((sum,row)=>sum+Number(row.amount),0);
  const invoiceCap=Number(order.fee_amount)+Number(order.expenses_amount)+Number(order.vat_amount);
  if(invoiced+amount>invoiceCap) redirect('/admin/production-services?error=Invoice%20would%20exceed%20the%20approved%20contractor%20fee%2C%20expenses%20and%20tax%20allowance');
  const {error}=await admin.from('production_payment_records').insert({
    work_order_id:id,direction:'outgoing',entry_type:'invoice',amount,currency:'ZAR',
    payment_reference:reference,evidence_reference:evidence||null,status:'verified',
    recorded_by:actor,verified_by:actor,verified_at:new Date().toISOString()
  });
  if(error) redirect('/admin/production-services?error='+encodeURIComponent(error.message));
  await audit(admin,actor,'work_order',id,'contractor_invoice_verified',{work_order_number:order.work_order_number,invoice_reference:reference,amount});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice='+encodeURIComponent('Contractor invoice '+reference+' recorded and verified'));
}

export async function recordContractorPayment(formData: FormData) {
  const actor=await requireAdmin();
  const id=clean(formData.get('work_order_id'),80);
  const reference=clean(formData.get('payment_reference'),180);
  const evidence=clean(formData.get('evidence_reference'),500);
  let amount=0;
  try { amount=money(formData.get('amount')); } catch { redirect('/admin/production-services?error=Invalid%20contractor%20payment%20amount'); }
  if(!id || !reference || amount<=0) redirect('/admin/production-services?error=Contractor%20payment%20amount%20and%20payment%20reference%20are%20required');
  const admin=createAdminClient();
  const {data:order}=await admin.from('production_work_orders').select('id,work_order_number,status').eq('id',id).maybeSingle();
  if(!order || !['booked','in_progress','delivered','accepted'].includes(order.status)) redirect('/admin/production-services?error=Contractor%20payments%20require%20an%20active%20work%20order');
  const [{data:invoices},{data:payments}]=await Promise.all([
    admin.from('production_payment_records').select('amount').eq('work_order_id',id).eq('direction','outgoing').eq('entry_type','invoice').eq('status','verified'),
    admin.from('production_payment_records').select('amount').eq('work_order_id',id).eq('direction','outgoing').eq('entry_type','payment').eq('status','verified')
  ]);
  const invoiceTotal=(invoices??[]).reduce((sum,row)=>sum+Number(row.amount),0);
  const paidTotal=(payments??[]).reduce((sum,row)=>sum+Number(row.amount),0);
  if(invoiceTotal<=0 || paidTotal+amount>invoiceTotal) redirect('/admin/production-services?error=Contractor%20payment%20cannot%20exceed%20verified%20invoices%20or%20be%20recorded%20before%20an%20invoice');
  const {error}=await admin.from('production_payment_records').insert({
    work_order_id:id,direction:'outgoing',entry_type:'payment',amount,currency:'ZAR',
    payment_reference:reference,evidence_reference:evidence||null,status:'verified',
    recorded_by:actor,verified_by:actor,verified_at:new Date().toISOString()
  });
  if(error) redirect('/admin/production-services?error='+encodeURIComponent(error.message));
  await audit(admin,actor,'work_order',id,'contractor_payment_verified',{work_order_number:order.work_order_number,payment_reference:reference,amount,paid_total:paidTotal+amount,invoice_total:invoiceTotal});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice='+encodeURIComponent('Contractor payment '+reference+' recorded'));
}

export async function updateWorkOrderStatus(formData: FormData) {
  const actor=await requireAdmin();
  const id=clean(formData.get('work_order_id'),80);
  const nextStatus=clean(formData.get('next_status'),30);
  const reference=clean(formData.get('status_reference'),500);
  if(!id || !reference) redirect('/admin/production-services?error=A%20status%20change%20requires%20a%20delivery%2C%20acceptance%20or%20cancellation%20reference');
  const admin=createAdminClient();
  const {data:order}=await admin.from('production_work_orders').select('id,request_id,work_order_number,status').eq('id',id).maybeSingle();
  if(!order) redirect('/admin/production-services?error=Work%20order%20not%20found');
  const allowed: Record<string,string[]> = {
    approved:['cancelled','disputed'],
    booked:['in_progress','cancelled','disputed'],
    in_progress:['delivered','cancelled','disputed'],
    delivered:['accepted','disputed'],
    disputed:['in_progress','cancelled','accepted']
  };
  if(!(allowed[order.status]??[]).includes(nextStatus)) redirect('/admin/production-services?error=Invalid%20work-order%20status%20transition');
  const {error}=await admin.from('production_work_orders').update({status:nextStatus,status_reference:reference}).eq('id',id).eq('status',order.status);
  if(error) redirect('/admin/production-services?error='+encodeURIComponent(error.message));
  await admin.from('production_service_requests').update({status:nextStatus}).eq('id',order.request_id);
  await audit(admin,actor,'work_order',id,'work_order_status_changed',{work_order_number:order.work_order_number,from:order.status,to:nextStatus,reference});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice='+encodeURIComponent('Work order '+order.work_order_number+' updated to '+nextStatus));
}

export async function recordVerifiedDeposit(formData: FormData) {
  const actor=await requireAdmin();
  const id=clean(formData.get('work_order_id'),80);
  const reference=clean(formData.get('payment_reference'),180);
  const evidence=clean(formData.get('evidence_reference'),500);
  let amount=0;
  try { amount=money(formData.get('amount')); } catch { redirect('/admin/production-services?error=Invalid%20deposit%20amount'); }
  if(!id || !reference || amount<=0) redirect('/admin/production-services?error=Deposit%20amount%20and%20payment%20reference%20are%20required');
  const admin=createAdminClient();
  const {data:order}=await admin.from('production_work_orders').select('id,request_id,work_order_number,status,deposit_required,total_amount').eq('id',id).maybeSingle();
  if(!order || order.status!=='approved') redirect('/admin/production-services?error=Only%20approved%20and%20not-yet-booked%20quotes%20can%20receive%20a%20deposit');
  const {data:existingDeposits}=await admin.from('production_payment_records').select('amount').eq('work_order_id',id).eq('entry_type','deposit').eq('status','verified');
  const alreadyPaid=(existingDeposits??[]).reduce((sum,row)=>sum+Number(row.amount),0);
  if(alreadyPaid+amount>Number(order.total_amount)) redirect('/admin/production-services?error=Deposit%20would%20exceed%20the%20approved%20work%20order%20total');
  const {error}=await admin.from('production_payment_records').insert({
    work_order_id:id,direction:'incoming',entry_type:'deposit',amount,currency:'ZAR',payment_reference:reference,
    evidence_reference:evidence||null,status:'verified',recorded_by:actor,verified_by:actor,verified_at:new Date().toISOString()
  });
  if(error) redirect('/admin/production-services?error='+encodeURIComponent(error.message));
  const {data:payments}=await admin.from('production_payment_records').select('amount').eq('work_order_id',id).eq('entry_type','deposit').eq('status','verified');
  const total=(payments??[]).reduce((sum,row)=>sum+Number(row.amount),0);
  if(total>=Number(order.deposit_required)){
    await admin.from('production_work_orders').update({status:'booked'}).eq('id',id).eq('status','approved');
    await admin.from('production_service_requests').update({status:'booked'}).eq('id',order.request_id);
  }
  await audit(admin,actor,'work_order',id,'deposit_verified',{work_order_number:order.work_order_number,amount,verified_deposit_total:total,deposit_required:order.deposit_required});
  revalidatePath('/admin/production-services');
  redirect('/admin/production-services?notice='+encodeURIComponent(total>=Number(order.deposit_required)?'Deposit verified; work order booked':'Deposit recorded; remaining deposit still due'));
}
