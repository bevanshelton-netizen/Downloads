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

  // Only staff-verified creators may access AI production; a self-created
  // creator profile or an unreviewed application is not an approval.
  if (!creator?.verified) redirect('/creators/apply?error=KORA%20creator%20approval%20is%20required%20to%20use%20AI%20Video%20Studio');

  const { data: jobs } = await supabase
    .from('kora_ai_video_jobs')
    .select('id,title,status,duration_seconds,estimated_cost_usd,created_at,kora_playback_id,error_message')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false })
    .limit(20);

  const providerEnabled = process.env.KORA_AI_VIDEO_ENABLED === 'true' && Boolean(process.env.RUNWAY_API_KEY);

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
