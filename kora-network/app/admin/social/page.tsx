import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { approveSocialPost, createSocialCampaign, recordSocialPublication } from './actions';

const platforms = ['facebook','instagram','tiktok','youtube','x','snapchat','whatsapp','telegram','linkedin'];

export default async function SocialOperations({searchParams}:{searchParams:Promise<{error?:string;created?:string}>}) {
  const supabase = await createClient();
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const {data:profile} = await supabase.schema('public').from('profiles').select('role').eq('id',user.id).maybeSingle();
  if (profile?.role !== 'admin') redirect('/');
  const params = await searchParams;
  const admin = supabase.schema('public');
  const [{data:events,error:eventError},{data:accounts},{data:posts,error:postError}] = await Promise.all([
    admin.from('ticket_events').select('id,title,slug,status,sales_enabled,starts_at').eq('status','published').order('starts_at'),
    admin.from('social_accounts').select('id,platform,account_name,profile_url,connection_status,integration_mode').order('platform'),
    admin.from('social_posts').select('id,campaign_id,platform,content,tracking_code,status,published_url,clicks,created_at,social_campaigns(name,event_id)').order('created_at',{ascending:false}).limit(80)
  ]);
  return <main><section className="subHero"><div className="eyebrow">KORA LIVE • GROWTH CONTROL ROOM</div><h1>Turn every event into a coordinated campaign.</h1><p>Create event-linked social posts, approve copy, publish through KORA’s official accounts and record the live post URL. Tracked links attribute event-page visits to each platform campaign.</p></section><section className="dashMain">
    {params.error?<div className="panel"><strong>{params.error}</strong></div>:null}
    {params.created?<div className="panel"><strong>Campaign and platform drafts created. They are not published yet.</strong></div>:null}
    <div className="panel"><h2>Build a social campaign</h2><p>Only published, verified KORA events are eligible. Select the platforms for which draft copy is required.</p>
      {eventError?<p>Event catalogue unavailable: {eventError.message}</p>:null}
      <form action={createSocialCampaign} className="formPanel">
        <label>Published event<select name="event_id" required defaultValue=""><option value="" disabled>Select an event</option>{(events??[]).map(e=><option value={e.id} key={e.id}>{e.title} {e.sales_enabled?'• ticket sales enabled':'• event page only'}</option>)}</select></label>
        <label>Campaign name<input name="name" minLength={3} maxLength={160} required placeholder="e.g. Cape Town Summer Concert — ticket launch"/></label>
        <label>Campaign message<textarea name="message" rows={5} minLength={10} maxLength={4500} required placeholder="Write approved event facts and a clear call to action. Do not claim unverified discounts, ticket availability or artist endorsements."/></label>
        <fieldset><legend>Platforms</legend><div className="grid two">{platforms.map(p=><label key={p}><input type="checkbox" name="platform" value={p}/> {p}</label>)}</div></fieldset>
        <button className="primary">Create campaign drafts</button>
      </form>
    </div>
    <div className="panel"><h2>Official social account register</h2><p>Accounts must be owned or authorised by KORA. OAuth tokens are never stored in these tables; future API connections must use IZAKHONO VAULT.</p>
      <div className="grid two">{platforms.map(p=>{const a=(accounts??[]).find(x=>x.platform===p);return <article className="moderationItem" key={p}><strong>{p}</strong><p>{a?.account_name??'Account not registered'} • {a?.connection_status??'not_connected'} • {a?.integration_mode??'manual'}</p>{a?.profile_url?<a href={a.profile_url} target="_blank" rel="noreferrer">Open account ↗</a>:null}</article>})}</div>
    </div>
    <div className="panel"><h2>Campaign publishing queue</h2>{postError?<p>Publishing queue unavailable: {postError.message}</p>:null}
      {(posts??[]).length?(posts??[]).map(post=><article className="moderationItem" key={post.id}><strong>{post.platform} • {post.status}</strong><p>{(post.social_campaigns as {name?:string}|null)?.name??'KORA LIVE campaign'} • tracked clicks: {post.clicks??0}</p><p style={{whiteSpace:'pre-wrap'}}>{post.content}</p><p>Tracking URL: <a href={`/s/${post.tracking_code}`}>/s/{post.tracking_code}</a></p>
        {post.status==='draft'?<form action={approveSocialPost}><input type="hidden" name="post_id" value={post.id}/><button className="secondary">Approve copy for publishing</button></form>:null}
        {post.status==='approved'?<form action={recordSocialPublication} className="inlineForm"><input type="hidden" name="post_id" value={post.id}/><label>Public post URL<input name="published_url" type="url" required placeholder="https://…"/></label><button className="primary">Record published post</button><small>Publish manually from the authorised KORA account, then record its public URL here.</small></form>:null}
        {post.published_url?<p><a href={post.published_url} target="_blank" rel="noreferrer">View published post ↗</a></p>:null}
      </article>):<p>No social posts have been created yet.</p>}
    </div>
  </section></main>;
}
