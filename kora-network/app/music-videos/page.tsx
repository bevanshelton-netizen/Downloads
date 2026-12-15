import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function MusicVideosPage() {
  let videos: Array<{ id: string; title: string; slug: string; synopsis: string | null; genre: string | null; primary_language: string | null; age_rating: string | null }> = [];
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from('productions')
      .select('id,title,slug,synopsis,genre,primary_language,age_rating')
      .eq('status', 'published')
      .ilike('genre', '%music%')
      .order('created_at', { ascending: false });
    videos = (data ?? []) as typeof videos;
  } catch {
    videos = [];
  }

  return (
    <main>
      <section className="subHero">
        <div className="eyebrow">KORA MUSIC VIDEOS • AFRICAN VISUAL CULTURE</div>
        <h1>Music has a picture.</h1>
        <p>Discover official music videos, live performances and visual releases from African artists. This is a dedicated music-video destination within KORA, separate from the film catalogue.</p>
        <p><Link className="secondary" href="/music">Explore KORA Music &amp; Artists →</Link></p>
      </section>
      <section>
        {videos.length ? <div className="grid">{videos.map((video) => (
          <Link className="card" href={`/watch/${video.slug}`} key={video.id}>
            <div className="poster"><span className="badge">MUSIC VIDEO</span><div className="cardBottom"><small>{video.genre || 'KORA MUSIC'} • {video.primary_language || 'AFRICAN'}</small><h3>{video.title}</h3><p>{video.synopsis || 'An African music visual release.'}</p><small>{video.age_rating || 'Unrated'}</small></div></div>
          </Link>
        ))}</div> : <div className="panel"><h3>The KORA music-video stage is ready for submissions.</h3><p>Approved music-video releases will appear here as they are published. Artists and rights holders can submit through KORA Creator Studio.</p><p><Link className="secondary" href="/creators/apply">Submit as an artist or creator →</Link></p></div>}
      </section>
    </main>
  );
}
