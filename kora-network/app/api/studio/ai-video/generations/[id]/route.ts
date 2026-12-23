import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

  const admin = createAdminClient().schema('public');
  const { data: job, error } = await admin
    .from('kora_ai_video_jobs')
    .select('id,owner_id,title,status,duration_seconds,estimated_cost_usd,provider_task_id,kora_playback_id,error_message')
    .eq('id', id)
    .maybeSingle();

  if (error || !job || job.owner_id !== user.id) return NextResponse.json({ error: 'Generation not found.' }, { status: 404 });
  if (!job.provider_task_id || ['succeeded','failed','cancelled'].includes(job.status)) {
    const { owner_id: _owner, provider_task_id: _task, ...safeJob } = job;
    return NextResponse.json({ job: safeJob });
  }

  const apiKey = process.env.RUNWAY_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Provider is not configured.' }, { status: 503 });

  try {
    const response = await fetch(`https://api.dev.runwayml.com/v1/tasks/${encodeURIComponent(job.provider_task_id)}`, {
      headers: { 'Authorization': `Bearer ${apiKey}`, 'X-Runway-Version': '2024-11-06' },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    const task = await response.json().catch(() => ({}));
    if (!response.ok) return NextResponse.json({ error: 'Could not retrieve provider task status.' }, { status: 502 });

    const statusMap: Record<string,string> = { PENDING: 'queued', THROTTLED: 'queued', RUNNING: 'processing', SUCCEEDED: 'succeeded', FAILED: 'failed', CANCELLED: 'cancelled' };
    const nextStatus = statusMap[String(task.status ?? '').toUpperCase()] ?? job.status;
    const outputUrl = Array.isArray(task.output) && typeof task.output[0] === 'string' ? task.output[0] : null;
    await admin.from('kora_ai_video_jobs').update({
      status: nextStatus,
      provider_output_url: outputUrl,
      error_code: task.failureCode ? String(task.failureCode).slice(0,100) : null,
      error_message: task.failure ? 'The provider reported that generation failed.' : null,
      completed_at: nextStatus === 'succeeded' || nextStatus === 'failed' ? new Date().toISOString() : null,
    }).eq('id', job.id);

    return NextResponse.json({
      job: {
        id: job.id,
        title: job.title,
        status: nextStatus,
        duration_seconds: job.duration_seconds,
        estimated_cost_usd: job.estimated_cost_usd,
        providerOutputReady: Boolean(outputUrl),
        storage: outputUrl ? 'temporary_provider_output_pending_kora_import' : 'processing',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Provider status check failed.' }, { status: 502 });
  }
}
