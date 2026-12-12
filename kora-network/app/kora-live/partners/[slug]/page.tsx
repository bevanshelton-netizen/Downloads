import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const {slug}=await params; const db=(await createClient()).schema('public');
 const {data}=await db.from('live_partner_pages').select('display_name,bio').eq('slug',slug).eq('status','published').maybeSingle();
 return {title:data?.display_name??'KORA LIVE Partner',description:data?.bio??'Verified KORA LIVE artist and promoter profile.'};
}
export default async function PartnerProfile({params}:Props){
 const {slug}=await params; const db=(await createClient()).schema('public');
 const {data:partner}=await db.from('live_partner_pages').select('id,display_name,partner_type,country_code,bio,website_url').eq('slug',slug).eq('status','published').maybeSingle();
 if(!partner) notFound();
 return <main><section className="subHero"><div className="eyebrow">KORA LIVE • VERIFIED {partner.partner_type.toUpperCase()}</div><h1>{partner.display_name}</h1><p>{partner.country_code??'International'} • {partner.bio??'Official KORA LIVE partner profile.'}</p>{partner.website_url?<a className="secondary" href={partner.website_url} target="_blank" rel="noreferrer">Official website ↗</a>:null}</section><section className="dashMain"><div className="panel"><h2>Events and offers</h2><p>Only event listings, ticket options and commercial offers verified for this partner will appear here.</p><Link href="/tickets">Explore published events →</Link></div><Link className="secondary" href="/kora-live/partners">Back to partner directory</Link></section></main>;
}