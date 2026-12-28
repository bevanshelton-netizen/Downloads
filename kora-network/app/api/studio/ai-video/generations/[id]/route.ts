import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createDirectVideoUpload } from '@/lib/video';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });

  const admin = createAdminClient();
  const { data: job, error } = await admin
    .from('kora_ai_video_jobs')
    .select('id,owner_id,title,status,duration_seconds,estimated_cost_usd,provider_task_id,provider_output_url,kora_playback_id,import_started_at,error_message')
    .eq('id', id)
    .maybeSingle();

  if (error || !job || job.owner_id !== user.id) return NextResponse.json({ error: 'Generation not found.' }, { status: 404 });
  if (!job.provider_task_id || ['succeeded','failed','cancelled'].includes(job.status)) {
    const { owner_id: _owner, provider_task_id: _task, ...safeJob } = job;
    return NextResponse.json({ job: safeJob });
  }

  const retryingImport = job.status === 'import_pending' && Boolean(job.provider_output_url);
  const apiKey = process.env.RUNWAY_API_KEY;
  if (!retryingImport && !apiKey) return NextResponse.json({ error: 'Provider is not configured.' }, { status: 503 });

  try {
    let task: Record<string, any> = {};
    let nextStatus = job.status;
    let outputUrl: string | null = job.provider_output_url ?? null;
    if (retryingImport) {
      // Reuse the already-generated provider URL; do not pay for another generation.
      nextStatus = 'succeeded';
    } else {
      const response = await fetch(`https://api.dev.runwayml.com/v1/tasks/${encodeURIComponent(job.provider_task_id)}`, {
        headers: { 'Authorization': `Bearer ${apiKey}`, 'X-Runway-Version': '2024-11-06' },
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      task = await response.json().catch(() => ({}));
      if (!response.ok) return NextResponse.json({ error: 'Could not retrieve provider task status.' }, { status: 502 });

      const statusMap: Record<string,string> = { PENDING: 'queued', THROTTLED: 'queued', RUNNING: 'processing', SUCCEEDED: 'succeeded', FAILED: 'failed', CANCELLED: 'cancelled' };
      nextStatus = statusMap[String(task.status ?? '').toUpperCase()] ?? job.status;
      outputUrl = Array.isArray(task.output) && typeof task.output[0] === 'string' ? task.output[0] : null;
    }
    let finalStatus = nextStatus;
    let playbackId: string | null = null;
    let importMessage: string | null = null;
    let importLeaseAt: string | null = null;

    if (nextStatus === 'succeeded' && !outputUrl) {
      // A provider success without a retrievable output is not a usable KORA asset.
      finalStatus = 'import_pending';
      importMessage = 'The provider reported success but did not return a video URL. This scene is not ready for KORA production.';
    }

    if (nextStatus === 'succeeded' && outputUrl) {
      if (process.env.VIDEO_PROVIDER === 'cloudflare') {
        try {
          const { data: existingAsset } = await admin.from('kora_ai_video_assets')
            .select('playback_id').eq('generation_job_id', job.id).maybeSingle();
          if (existingAsset?.playback_id) {
            playbackId = existingAsset.playback_id;
          } else if (job.kora_playback_id) {
            // The upload completed previously but asset registration did not.
            // Reuse the persisted Cloudflare UID instead of uploading a duplicate.
            playbackId = job.kora_playback_id;
          } else {
            // Atomic five-minute import lease: overlapping status refreshes must not
            // both create a Cloudflare upload for the same generated scene.
            const staleLease = new Date(Date.now() - 5 * 60 * 1000).toISOString();
            importLeaseAt = new Date().toISOString();
            const { data: lease, error: leaseError } = await admin.from('kora_ai_video_jobs')
              .update({ import_started_at: importLeaseAt })
              .eq('id', job.id)
              .is('kora_playback_id', null)
              .or(`import_started_at.is.null,import_started_at.lt.${staleLease}`)
              .select('id').maybeSingle();
            if (leaseError) throw new Error('KORA could not reserve the media import.');
            if (!lease) {
              // Another request owns the import. Return without writing stale job
              // fields, which could otherwise overwrite its playback UID or status.
              return NextResponse.json({ job: {
                id: job.id,
                title: job.title,
                status: 'import_pending',
                duration_seconds: job.duration_seconds,
                estimated_cost_usd: job.estimated_cost_usd,
                kora_playback_id: job.kora_playback_id,
                providerOutputReady: Boolean(outputUrl),
                importInProgress: true,
              } });
            }
            const upload = await createDirectVideoUpload(Math.max(60, job.duration_seconds + 10));
            const generatedVideo = await fetch(outputUrl, { cache: 'no-store', signal: AbortSignal.timeout(60000) });
            if (!generatedVideo.ok) throw new Error('Generated video could not be retrieved.');
            const form = new FormData();
            form.append('file', await generatedVideo.blob(), 'kora-ai-scene.mp4');
            const uploaded = await fetch(upload.uploadUrl, {
              method: 'POST',
              body: form,
              signal: AbortSignal.timeout(120000),
            });
            if (!uploaded.ok) throw new Error('KORA media storage did not accept the generated video.');
            playbackId = upload.assetId;
            // Persist the storage UID before the separate asset-ledger insert.
            // A retry can then register this same asset without another upload.
            const { error: playbackSaveError } = await admin.from('kora_ai_video_jobs')
              .update({ kora_playback_id: playbackId, import_started_at: null }).eq('id', job.id);
            if (playbackSaveError) throw new Error('KORA could not save the imported media reference.');
          }

          const { data: ownerJob } = await admin.from('kora_ai_video_jobs')
            .select('owner_id,creator_id').eq('id', job.id).single();
          if (!ownerJob) throw new Error('KORA generation ownership record is missing.');
          const { error: assetError } = await admin.from('kora_ai_video_assets').insert({
            generation_job_id: job.id,
            owner_id: ownerJob.owner_id,
            creator_id: ownerJob.creator_id,
            provider: 'cloudflare_stream',
            playback_id: playbackId,
            status: 'ready',
          });
          if (assetError) {
            // A concurrent request may have completed the unique ledger insert.
            const { data: racedAsset } = await admin.from('kora_ai_video_assets')
              .select('playback_id').eq('generation_job_id', job.id).maybeSingle();
            if (!racedAsset?.playback_id) throw new Error('KORA could not register the generated media asset.');
            playbackId = racedAsset.playback_id;
          }
        } catch {
          if (importLeaseAt) {
            await admin.from('kora_ai_video_jobs').update({ import_started_at: null })
              .eq('id', job.id).eq('import_started_at', importLeaseAt).is('kora_playback_id', null);
          }
          finalStatus = 'import_pending';
          importMessage = 'Video generation finished, but import into KORA media storage needs attention. If another import is in progress, refresh shortly.';
        }
      } else {
        finalStatus = 'import_pending';
        importMessage = 'Video generation finished. Configure KORA managed media storage before this clip can be used in a production.';
      }
    }

    const { error: jobSaveError } = await admin.from('kora_ai_video_jobs').update({
      status: finalStatus,
      provider_output_url: outputUrl,
      ...(playbackId ? { kora_playback_id: playbackId } : {}),
      error_code: task.failureCode ? String(task.failureCode).slice(0,100) : null,
      error_message: task.failure ? 'The provider reported that generation failed.' : importMessage,
      completed_at: ['succeeded','import_pending','failed'].includes(finalStatus) ? new Date().toISOString() : null,
    }).eq('id', job.id);
    if (jobSaveError) {
      // Never tell the creator that a state transition succeeded when its durable
      // job record could not be updated. A later refresh can safely reconcile the
      // already-registered media asset or retry the pending import.
      return NextResponse.json({ error: 'KORA could not save the latest generation status. Refresh to retry safely.' }, { status: 503 });
    }

    return NextResponse.json({
      job: {
        id: job.id,
        title: job.title,
        status: finalStatus,
        duration_seconds: job.duration_seconds,
        estimated_cost_usd: job.estimated_cost_usd,
        kora_playback_id: playbackId,
        providerOutputReady: Boolean(outputUrl),
      },
    });
  } catch {
    return NextResponse.json({ error: 'Provider status check failed.' }, { status: 502 });
  }
}
