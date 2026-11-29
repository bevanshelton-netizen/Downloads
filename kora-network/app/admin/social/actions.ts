'use server';

import { randomBytes } from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const platforms = ['facebook','instagram','tiktok','youtube','x','snapchat','whatsapp','telegram','linkedin'] as const;

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: profile } = await supabase.schema('public').from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (!profile || profile.role !== 'admin') redirect('/');
  return user;
}

function safeSlug(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

export async function createSocialCampaign(formData: FormData) {
  const user = await requireAdmin();
  const eventId = String(formData.get('event_id') ?? '');
  const name = String(formData.get('name') ?? '').trim().slice(0,160);
  const message = String(formData.get('message') ?? '').trim().slice(0,4500);
  const selected = [...new Set(formData.getAll('platform').map(String).filter((p): p is typeof platforms[number] => platforms.includes(p as typeof platforms[number])))];
  if (!eventId || name.length < 3 || message.length < 10 || !selected.length) redirect('/admin/social?error=Enter%20a%20campaign%20name%2C%20message%20and%20at%20least%20one%20platform');

  const admin = createAdminClient().schema('public');
  const { data: event, error: eventError } = await admin.from('ticket_events').select('id,title,slug,status,sales_enabled').eq('id',eventId).maybeSingle();
  if (eventError || !event || event.status !== 'published') redirect('/admin/social?error=Only%20verified%20published%20events%20can%20be%20promoted');
  const { data: campaign, error } = await admin.from('social_campaigns').insert({
    event_id: event.id, name, objective: 'ticket_referrals', status: 'draft', paid_budget: 0, created_by: user.id
  }).select('id').single();
  if (error || !campaign) redirect('/admin/social?error=Campaign%20could%20not%20be%20created');

  const destinationPath = `/tickets/${safeSlug(event.slug)}`;
  const rows = selected.map(platform => ({
    campaign_id: campaign.id,
    platform,
    content: message,
    destination_path: destinationPath,
    tracking_code: randomBytes(9).toString('hex'),
    status: 'draft'
  }));
  const { error: postsError } = await admin.from('social_posts').insert(rows);
  if (postsError) redirect(`/admin/social?error=${encodeURIComponent(postsError.message)}`);
  revalidatePath('/admin/social');
  redirect('/admin/social?created=1');
}

export async function approveSocialPost(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get('post_id') ?? '');
  if (!id) redirect('/admin/social?error=Missing%20post');
  const admin = createAdminClient().schema('public');
  const { data: post } = await admin.from('social_posts').select('id,campaign_id').eq('id',id).maybeSingle();
  if (!post) redirect('/admin/social?error=Post%20not%20found');
  const { error } = await admin.from('social_posts').update({status:'approved',updated_at:new Date().toISOString()}).eq('id',id).eq('status','draft');
  if (error) redirect(`/admin/social?error=${encodeURIComponent(error.message)}`);
  revalidatePath('/admin/social');
}

export async function recordSocialPublication(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get('post_id') ?? '');
  const publishedUrl = String(formData.get('published_url') ?? '').trim();
  let parsed: URL;
  try { parsed = new URL(publishedUrl); } catch { redirect('/admin/social?error=Enter%20the%20public%20post%20URL'); }
  if (parsed.protocol !== 'https:') redirect('/admin/social?error=Publication%20URL%20must%20use%20HTTPS');
  const admin = createAdminClient().schema('public');
  const { error } = await admin.from('social_posts').update({
    status:'published', published_url:parsed.toString(), published_at:new Date().toISOString(), updated_at:new Date().toISOString()
  }).eq('id',id).eq('status','approved');
  if (error) redirect(`/admin/social?error=${encodeURIComponent(error.message)}`);
  revalidatePath('/admin/social');
}
