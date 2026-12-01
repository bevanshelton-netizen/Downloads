import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
export const dynamic='force-dynamic';
export async function GET(request:NextRequest,{params}:{params:Promise<{code:string}>}){
 const {code}=await params;
 if(!/^[a-f0-9]{18}$/.test(code)) return NextResponse.redirect(new URL('/tickets',request.url),302);
 const referrer=request.headers.get('referer'); let host:string|null=null;
 try{if(referrer)host=new URL(referrer).hostname.slice(0,200);}catch{}
 const db=createAdminClient().schema('public');
 const {data,error}=await db.rpc('record_kora_social_click',{p_tracking_code:code,p_referrer_host:host});
 const destination=data?.[0]?.destination_path;
 if(error||!destination||!(destination.startsWith('/tickets/')||destination.startsWith('/events/')||destination.startsWith('/artists/'))) return NextResponse.redirect(new URL('/tickets',request.url),302);
 const target=new URL(destination,request.url);\n if(destination.startsWith('/tickets/')) target.searchParams.set('kora_ref',code);\n return NextResponse.redirect(target,302);
}
