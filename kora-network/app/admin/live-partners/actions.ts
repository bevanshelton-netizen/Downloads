'use server';
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
async function requireAdmin(){const s=await createClient();const {data:{user}}=await s.auth.getUser();if(!user)redirect('/login');const {data:p}=await s.schema('public').from('profiles').select('role').eq('id',user.id).maybeSingle();if(p?.role!=='admin')redirect('/');return user;}
function slugify(s:string){return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60);}
export async function approvePartnerApplication(formData:FormData){
 const admin=await requireAdmin();const id=String(formData.get('application_id')??'');const db=createAdminClient().schema('public');
 const {data:a}=await db.from('live_partner_applications').select('*').eq('id',id).eq('status','submitted').maybeSingle();if(!a)redirect('/admin/live-partners?error=Application%20not%20available');
 const slug=slugify(a.display_name)+'-'+randomUUID().slice(0,6);
 const {data:page,error:pageError}=await db.from('live_partner_pages').insert({owner_id:a.user_id,partner_type:a.partner_type,slug,display_name:a.display_name,country_code:a.country_code,bio:a.bio,website_url:a.website_url,commission_bps:1000,status:'pending'}).select('id').single();
 if(pageError||!page)redirect('/admin/live-partners?error='+encodeURIComponent(pageError?.message??'Partner page could not be created'));
 const {error:agreementError}=await db.from('live_partner_agreements').insert({partner_page_id:page.id,agreement_type:'standard_marketplace',status:'draft',scope_description:'Proposed standard marketplace terms: KORA commission of 10% of qualifying KORA-attributed net receipts, excluding separately itemised taxes, refunds/chargebacks and agreed payment-processing costs. Transactions remain disabled until a full written agreement is signed and activated.',commission_bps:1000});
 if(agreementError){await db.from('live_partner_pages').delete().eq('id',page.id);redirect('/admin/live-partners?error='+encodeURIComponent(agreementError.message));}
 const {data:reviewed,error}=await db.from('live_partner_applications').update({status:'approved',reviewed_by:admin.id,reviewed_at:new Date().toISOString()}).eq('id',id).eq('status','submitted').select('id').maybeSingle();if(error||!reviewed){await db.from('live_partner_agreements').delete().eq('partner_page_id',page.id);await db.from('live_partner_pages').delete().eq('id',page.id);redirect('/admin/live-partners?error='+encodeURIComponent(error?.message??'Application changed during review; refresh and retry'));}
 revalidatePath('/admin/live-partners');revalidatePath('/kora-live/partners');
}
export async function verifyAndPublishPartner(formData:FormData){
 const admin=await requireAdmin();
 const partnerPageId=String(formData.get('partner_page_id')??'');
 const agreementId=String(formData.get('agreement_id')??'');
 const identityEvidenceRef=String(formData.get('identity_evidence_ref')??'').trim();
 const authorityEvidenceRef=String(formData.get('authority_evidence_ref')??'').trim();
 const evidenceReviewAttested=String(formData.get('evidence_review_attested')??'')==='yes';
 if(!partnerPageId||!agreementId||identityEvidenceRef.length<4||identityEvidenceRef.length>512||authorityEvidenceRef.length<4||authorityEvidenceRef.length>512||!evidenceReviewAttested)redirect('/admin/live-partners?error=Evidence%20references,%20review%20attestation%20and%20signed%20agreement%20are%20required');
 const db=createAdminClient().schema('public');
 const {error}=await db.rpc('publish_verified_kora_partner',{
  p_partner_page_id:partnerPageId,
  p_agreement_id:agreementId,
  p_identity_evidence_ref:identityEvidenceRef,
  p_authority_evidence_ref:authorityEvidenceRef,
  p_verified_by:admin.id,
  p_evidence_review_attested:evidenceReviewAttested
 });
 if(error)redirect('/admin/live-partners?error='+encodeURIComponent(error.message));
 revalidatePath('/admin/live-partners');revalidatePath('/kora-live/partners');
}
export async function declinePartnerApplication(formData:FormData){await requireAdmin();const id=String(formData.get('application_id')??'');const db=createAdminClient().schema('public');const {error}=await db.from('live_partner_applications').update({status:'declined'}).eq('id',id).eq('status','submitted');if(error)redirect('/admin/live-partners?error='+encodeURIComponent(error.message));revalidatePath('/admin/live-partners');}
