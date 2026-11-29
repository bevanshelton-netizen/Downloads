'use server';
import { randomBytes } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
const platforms=['facebook','instagram','tiktok','youtube','x','snapchat','whatsapp','telegram','linkedin'] as const;
async function requireAdmin(){
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect('/login');
 const {data:profile}=await supabase.schema('public').from('profiles').select('role').eq('id',user.id).maybeSingle();
 if(!profile||profile.role!=='admin') redirect('/');
 return user;
}
function safeSlug(value:string){return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60);}
export async function createSocialCampaign(formData:FormData){
 const user=await requireAdmin();
 const eventId=String(formData.get('event_id')??'');
 const name=String(formData.get('name')??'').trim().slice(0,160);
 const message=String(formData.get('message')??'').trim().slice(0,4500);
 const selected=[...new Set(formData.getAll('platform').map(String).filter((p):p is typeof platforms[number]=>platforms.includes(p as typeof platforms[number])))];
 if(!eventId||name.length<3||message.length<10||!selected.length) redirect('/admin/social?error=Complete%20the%20campaign%20details');
 const db=createAdminClient().schema('public');
 const {data:event,error:eventError}=await db.from('ticket_events').select('id,slug,status').eq('id',eventId).maybeSingle();
 if(eventError||!event||event.status!=='published') redirect('/admin/social?error=Only%20published%20events%20can%20be%20promoted');
 const {data:campaign,error}=await db.from('social_campaigns').insert({event_id:event.id,name,objective:'ticket_referrals',status:'draft',paid_budget:0,created_by:user.id}).select('id').single();
 if(error||!campaign) redirect('/admin/social?error=Could%20not%20create%20campaign');
 const destinationPath=`/tickets/${safeSlug(event.slug)}`;
 const rows=selected.map(platform=>({campaign_id:campaign.id,platform,content:message,destination_path:destinationPath,tracking_code:randomBytes(9).toString('hex'),status:'draft'}));
 const {error:postsError}=await db.from('social_posts').insert(rows);
 if(postsError) redirect(`/admin/social?error=${encodeURIComponent(postsError.message)}`);
 revalidatePath('/admin/social'); redirect('/admin/social?created=1');
}
export async function approveSocialPost(formData:FormData){
 await requireAdmin(); const id=String(formData.get('post_id')??'');
 const db=createAdminClient().schema('public');
 const {error}=await db.from('social_posts').update({status:'approved',updated_at:new Date().toISOString()}).eq('id',id).eq('status','draft');
 if(error) redirect(`/admin/social?error=${encodeURIComponent(error.message)}`);
 revalidatePath('/admin/social');
}
export async function recordSocialPublication(formData:FormData){
 await requireAdmin(); const id=String(formData.get('post_id')??''); const value=String(formData.get('published_url')??'').trim();
 let url:URL; try{url=new URL(value);}catch{redirect('/admin/social?error=Enter%20the%20public%20post%20URL');}
 if(url.protocol!=='https:') redirect('/admin/social?error=Publication%20URL%20must%20use%20HTTPS');
 const db=createAdminClient().schema('public');
 const {error}=await db.from('social_posts').update({status:'published',published_url:url.toString(),published_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id).eq('status','approved');
 if(error) redirect(`/admin/social?error=${encodeURIComponent(error.message)}`);
 revalidatePath('/admin/social');
}
export async function activateSocialCampaign(formData:FormData){
 await requireAdmin(); const id=String(formData.get('campaign_id')??'');
 const db=createAdminClient().schema('public');
 const {data:campaign}=await db.from('social_campaigns').select('id,event_id,status').eq('id',id).maybeSingle();
 if(!campaign||!['draft','approved','paused'].includes(campaign.status)) redirect('/admin/social?error=Campaign%20cannot%20be%20activated');
 const [{data:posts},{data:event}]=await Promise.all([
  db.from('social_posts').select('id,status').eq('campaign_id',id),
  db.from('ticket_events').select('id,status').eq('id',campaign.event_id).maybeSingle()
 ]);
 if(!posts?.length||posts.some(p=>p.status!=='published')||event?.status!=='published') redirect('/admin/social?error=Publish%20all%20posts%20and%20keep%20the%20event%20published%20before%20activation');
 const {error}=await db.from('social_campaigns').update({status:'active',updated_at:new Date().toISOString()}).eq('id',id);
 if(error) redirect(`/admin/social?error=${encodeURIComponent(error.message)}`);
 revalidatePath('/admin/social');
}
