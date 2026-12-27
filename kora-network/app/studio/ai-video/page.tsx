import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import AiVideoStudio from '@/components/AiVideoStudio';

export const metadata = {
  title: 'AI Video Studio',
  description: 'Create cinematic video scenes inside KORA Creator Studio.',
};

export default async function AiVideoStudioPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login?next=/studio/ai-video');

  const { data: creator } = await supabase
    .from('creators')
    .select('id,name,verified')
    .eq('owner_id', user.id)
    .maybeSingle();

  // The application status is staff-managed under RLS. Do not use creators.verified
  // as an authorization signal: the creator profile update policy permits owners
  // to update their own profile fields.
  const { data: approval } = await supabase
    .from('creator_applications')
    .select('id')
    .eq('user_id', user.id)
    .eq('status', 'accepted')
    .maybeSingle();

  if (!creator || !approval) redirect('/creators/apply?error=KORA%20creator%20approval%20is%20required%20to%20use%20AI%20Video%20Studio');

  const { data: jobs } = await supabase
    .from('kora_ai_video_jobs')
    .select('id,title,status,duration_seconds,estimated_cost_usd,created_at,kora_playback_id,error_message')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false })
    .limit(20);

  const providerEnabled = process.env.KORA_AI_VIDEO_ENABLED === 'true'
    && Boolean(process.env.RUNWAY_API_KEY)
    && process.env.VIDEO_PROVIDER === 'cloudflare'
    && Boolean(process.env.CLOUDFLARE_ACCOUNT_ID)
    && Boolean(process.env.CLOUDFLARE_STREAM_TOKEN)
    && Boolean(process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE);

  return (
    <main>
      <section className="subHero">
        <div className="eyebrow">KORA CREATOR STUDIO • AI PRODUCTION</div>
        <h1>KORA AI Video Studio</h1>
        <p>Turn ideas and storyboards into cinematic scenes. Generate, organise and prepare original video for KORA productions.</p>
        <div className="actions">
          <Link className="secondary" href="/studio">← Back to Creator Studio</Link>
          <span className="eyebrow">PROVIDER: RUNWAY DEV • ADAPTER MODE</span>
        </div>
      </section>
      <section className="dashMain">
        <AiVideoStudio initialJobs={jobs ?? []} providerEnabled={providerEnabled} />
      </section>
    </main>
  );
}
