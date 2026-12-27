import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RUNWAY_API = 'https://api.dev.runwayml.com/v1';
const MODEL = 'muse_video_2';
const COST_PER_SECOND_USD = 0.08;

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in to KORA Creator Studio first.' }, { status: 401 });

  const { data: creator } = await supabase
    .from('creators')
    .select('id')
    .eq('owner_id', user.id)
    .maybeSingle();
  // Approval is the staff-managed application state, protected by RLS.
  // Do not trust creators.verified here because creator owners can update
  // their own profile row under the existing creator-update policy.
  const { data: approval } = await supabase
    .from('creator_applications')
    .select('id')
    .eq('user_id', user.id)
    .eq('status', 'accepted')
    .maybeSingle();
  if (!creator || !approval) return NextResponse.json({ error: 'An approved KORA creator account is required.' }, { status: 403 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });

  const title = String(body.title ?? '').trim().slice(0, 100);
  const promptText = String(body.promptText ?? '').trim();
  const duration = Number(body.duration);
  const ratio = String(body.ratio ?? '720:1280');
  const confirmed = body.confirmEstimatedCost === true;

  if (title.length < 2 || promptText.length < 20 || promptText.length > 4000) {
    return NextResponse.json({ error: 'Provide a scene title and a prompt between 20 and 4,000 characters.' }, { status: 400 });
  }
  if (!Number.isInteger(duration) || duration < 4 || duration > 30) {
    return NextResponse.json({ error: 'Choose a duration between 4 and 30 seconds.' }, { status: 400 });
  }
  const allowedRatios = new Set(['720:1280','1280:720','720:720','960:720','720:960','1680:720']);
  if (!allowedRatios.has(ratio)) return NextResponse.json({ error: 'Unsupported aspect ratio.' }, { status: 400 });
  if (!confirmed) return NextResponse.json({ error: 'Review and confirm the estimated cost before requesting generation.' }, { status: 400 });

  // Fail closed. Merely adding an API key cannot activate paid generation.
  if (process.env.KORA_AI_VIDEO_ENABLED !== 'true') {
    return NextResponse.json({
      error: 'KORA AI Video Studio is in preview mode. Paid generation is locked until IZAKHONO explicitly enables the provider.',
      estimatedCostUsd: Number((duration * COST_PER_SECOND_USD).toFixed(2)),
    }, { status: 503 });
  }

  const apiKey = process.env.RUNWAY_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'The Runway Dev provider key is not configured.' }, { status: 503 });

  // Never spend provider credits unless KORA's managed media destination is ready.
  const mediaStorageReady = process.env.VIDEO_PROVIDER === 'cloudflare'
    && Boolean(process.env.CLOUDFLARE_ACCOUNT_ID)
    && Boolean(process.env.CLOUDFLARE_STREAM_TOKEN)
    && Boolean(process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE);
  if (!mediaStorageReady) {
    return NextResponse.json({ error: 'KORA managed video storage is not configured. No generation request was sent.' }, { status: 503 });
  }

  const estimatedCost = Number((duration * COST_PER_SECOND_USD).toFixed(2));
  const admin = createAdminClient();
  const { data: job, error: insertError } = await admin
    .from('kora_ai_video_jobs')
    .insert({
      owner_id: user.id,
      creator_id: creator.id,
      title,
      prompt_text: promptText,
      provider: 'runway_dev',
      model: MODEL,
      status: 'queued',
      duration_seconds: duration,
      aspect_ratio: ratio,
      estimated_cost_usd: estimatedCost,
    })
    .select('id,title,status,duration_seconds,estimated_cost_usd,created_at')
    .single();

  if (insertError || !job) {
    return NextResponse.json({ error: 'KORA could not save this generation request.' }, { status: 500 });
  }

  try {
    const response = await fetch(`${RUNWAY_API}/text_to_video`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'X-Runway-Version': '2024-11-06',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        promptText,
        ratio,
        duration,
      }),
      signal: AbortSignal.timeout(30000),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.id) {
      await admin.from('kora_ai_video_jobs').update({
        status: 'failed',
        error_code: String(result.error ?? response.status).slice(0, 100),
        error_message: 'The video provider rejected the request. No KORA video was created.',
      }).eq('id', job.id);
      return NextResponse.json({ error: 'The video provider could not accept the request.' }, { status: 502 });
    }

    await admin.from('kora_ai_video_jobs').update({
      provider_task_id: result.id,
      status: 'submitted',
    }).eq('id', job.id);

    return NextResponse.json({ job: { ...job, status: 'submitted' } }, { status: 202 });
  } catch {
    await admin.from('kora_ai_video_jobs').update({
      status: 'failed',
      error_code: 'provider_unreachable',
      error_message: 'KORA could not reach the video provider.',
    }).eq('id', job.id);
    return NextResponse.json({ error: 'The video provider is temporarily unreachable.' }, { status: 502 });
  }
}
