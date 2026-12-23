'use client';

import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';

type Job = {
  id: string;
  title: string;
  status: string;
  duration_seconds: number;
  estimated_cost_usd: number;
  created_at: string;
  kora_playback_id: string | null;
  error_message: string | null;
};

const DEFAULT_PROMPT = 'A cinematic, photorealistic South African drama. An elderly man sits quietly on a brick verandah in warm late-afternoon light. A gentle breeze moves the potted ferns. He looks towards his neighbour’s home with a thoughtful, regretful expression. The camera slowly pushes towards his face. Natural human movement, authentic South African neighbourhood, premium television cinematography. No text, no subtitles, no logos.';

export default function AiVideoStudio({ initialJobs, providerEnabled }: { initialJobs: Job[]; providerEnabled: boolean }) {
  const [title, setTitle] = useState('The Empty Chair — Opening Shot');
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [duration, setDuration] = useState(5);
  const [ratio, setRatio] = useState('720:1280');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [jobs, setJobs] = useState(initialJobs);

  const estimate = useMemo(() => duration * 0.08, [duration]);

  async function createGeneration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice('');
    setBusy(true);
    try {
      const response = await fetch('/api/studio/ai-video/generations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, promptText: prompt, duration, ratio, confirmEstimatedCost: confirmed }),
      });
      const result = await response.json();
      if (!response.ok) {
        setNotice(result.error || 'Video generation is not currently available.');
        return;
      }
      setJobs((current) => [result.job, ...current]);
      setNotice('Your generation request has been submitted to KORA.');
      setConfirmed(false);
    } catch {
      setNotice('KORA could not reach the generation service. Please try again later.');
    } finally {
      setBusy(false);
    }
  }

  async function refreshJob(id: string) {
    try {
      const response = await fetch(`/api/studio/ai-video/generations/${id}`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not refresh this job.');
      setJobs((current) => current.map((job) => job.id === id ? { ...job, ...result.job } : job));
      setNotice('Generation status refreshed.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not refresh generation status.');
    }
  }

  return (
    <div className="grid two">
      <section className="panel formPanel">
        <div className="eyebrow">DIRECT YOUR SCENE</div>
        <h2>From words to moving pictures</h2>
        <p>Describe the action, character, setting, camera movement, lighting and mood. KORA keeps your prompt attached to the production.</p>
        <form onSubmit={createGeneration}>
          <label>Scene title
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required />
          </label>
          <label>Describe your video
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} minLength={20} maxLength={4000} rows={9} required />
          </label>
          <div className="formGrid">
            <label>Duration
              <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
                {[4,5,6,8,10,15,20,30].map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
              </select>
            </label>
            <label>Aspect ratio
              <select value={ratio} onChange={(e) => setRatio(e.target.value)}>
                <option value="720:1280">9:16 — Reels / Shorts</option>
                <option value="1280:720">16:9 — Television / YouTube</option>
                <option value="720:720">1:1 — Square</option>
                <option value="960:720">4:3 — Classic</option>
                <option value="720:960">3:4 — Portrait</option>
                <option value="1680:720">21:9 — Cinema</option>
              </select>
            </label>
          </div>
          <div className="panel" style={{ marginTop: 16 }}>
            <div className="eyebrow">COST PREVIEW • USD</div>
            <h3>${estimate.toFixed(2)} estimated</h3>
            <p>Indicative estimate for Muse Video 2 at $0.08 per second. Final provider charges may vary by model and settings.</p>
            <label className="checkRow">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              I have reviewed this estimate and authorise this generation if the service is enabled.
            </label>
          </div>
          <button className="primary" type="submit" disabled={busy || !providerEnabled || !confirmed || prompt.trim().length < 20}>
            {busy ? 'Checking availability…' : providerEnabled ? 'Create video' : 'Generation locked'}
          </button>
        </form>
        {notice ? <p role="status" className="panel">{notice}</p> : null}
        <div className="panel" style={{ marginTop: 16 }}>
          <div className="eyebrow">CURRENT SERVICE STATUS</div>
          <strong>{providerEnabled ? 'Provider adapter is configured.' : 'Generation is locked pending provider credentials and activation.'}</strong>
          <p>{providerEnabled ? 'The generation provider is configured. Every generation still requires an explicit cost confirmation.' : 'No paid request will be sent and no credits will be purchased automatically. The studio interface and provider adapter are being prepared first.'}</p>
        </div>
      </section>

      <section className="panel">
        <div className="eyebrow">PRODUCTION WORKSPACE</div>
        <h2>Your generated scenes</h2>
        <p>Generation history will appear here. Finished clips will be moved into KORA-managed media storage before they are used in a published production.</p>
        {jobs.length ? <div className="productionList">
          {jobs.map((job) => <article className="productionRow" key={job.id}>
            <strong>{job.title}</strong>
            <span>{job.status} • {job.duration_seconds}s • ${Number(job.estimated_cost_usd).toFixed(2)} estimate</span>
            {job.kora_playback_id ? <span>KORA playback ID: {job.kora_playback_id}</span> : null}
            {job.error_message ? <span>{job.error_message}</span> : null}
            {['queued','submitted','processing','import_pending'].includes(job.status) ? <button className="secondary" type="button" onClick={() => refreshJob(job.id)}>{job.status === 'import_pending' ? 'Retry KORA media import' : 'Refresh status'}</button> : null}
          </article>)}
        </div> : <div className="panel"><h3>No scenes yet</h3><p>Your first approved generation will be listed here.</p></div>}
        <div className="panel" style={{ marginTop: 18 }}>
          <div className="eyebrow">KORA PRODUCTION METHOD</div>
          <p><strong>1.</strong> Write the scene.</p>
          <p><strong>2.</strong> Improve the prompt and lock the visual direction.</p>
          <p><strong>3.</strong> Generate individual shots.</p>
          <p><strong>4.</strong> Preserve character continuity across scenes.</p>
          <p><strong>5.</strong> Assemble, review and submit the completed production.</p>
        </div>
      </section>
    </div>
  );
}
