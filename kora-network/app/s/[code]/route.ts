import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, {params}:{params:Promise<{code:string}>}) {
  const {code} = await params;
  if (!/^[a-f0-9]{18}$/.test(code)) return NextResponse.redirect(new URL('/tickets',request.url),302);
  const admin = createAdminClient().schema('public');
  const {data:post} = await admin.from('social_posts').select('id,destination_path,status,social_campaigns!inner(status)').eq('tracking_code',code).eq('status','published').eq('social_campaigns.status','active').maybeSingle();
  if (!post?.destination_path || !(post.destination_path.startsWith('/tickets/') || post.destination_path.startsWith('/events/') || post.destination_path.startsWith('/artists/'))) {
    return NextResponse.redirect(new URL('/tickets',request.url),302);
  }
  const referrer = request.headers.get('referer');
  let referrerHost: string | null = null;
  try { if (referrer) referrerHost = new URL(referrer).hostname.slice(0,200); } catch {}
  await admin.from('social_clicks').insert({post_id:post.id,referrer_host:referrerHost});
  await admin.from('social_posts').update({clicks:((post as {clicks?:number}).clicks??0)+1}).eq('id',post.id);
  return NextResponse.redirect(new URL(post.destination_path,request.url),302);
}
