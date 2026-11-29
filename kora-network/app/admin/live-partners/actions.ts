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
 const {error:pageError}=await db.from('live_partner_pages').insert({owner_id:a.user_id,partner_type:a.partner_type,slug,display_name:a.display_name,country_code:a.country_code,bio:a.bio,website_url:a.website_url,commission_bps:1000,status:'published',verified_at:new Date().toISOString(),published_at:new Date().toISOString()});
 if(pageError)redirect('/admin/live-partners?error='+encodeURIComponent(pageError.message));
 const {error}=await db.from('live_partner_applications').update({status:'approved',reviewed_by:admin.id,reviewed_at:new Date().toISOString()}).eq('id',id);if(error)redirect('/admin/live-partners?error='+encodeURIComponent(error.message));
 revalidatePath('/admin/live-partners');revalidatePath('/kora-live/partners');
}
export async function declinePartnerApplication(formData:FormData){await requireAdmin();const id=String(formData.get('application_id')??'');const db=createAdminClient().schema('public');const {error}=await db.from('live_partner_applications').update({status:'declined'}).eq('id',id).eq('status','submitted');if(error)redirect('/admin/live-partners?error='+encodeURIComponent(error.message));revalidatePath('/admin/live-partners');}