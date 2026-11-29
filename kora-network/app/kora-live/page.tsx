import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'KORA LIVE — International Concerts, Festivals & Events',
  description: 'Discover international concerts, artists and festivals. Follow KORA LIVE for event announcements, authorised ticket offers and concert stories.',
  openGraph: { title: 'KORA LIVE — The world takes the stage', description: 'Discover concerts, festivals and live experiences with KORA LIVE.', type: 'website' }
};

const pillars = [
  ['Discover the next big show','Find concerts, festivals and cultural events by artist, city, country and date.'],
  ['Get closer to the artists','Watch authorised interviews, previews, backstage stories and event highlights.'],
  ['Find trusted ticket routes','Explore verified event details and buy through authorised ticketing partners.'],
  ['Follow every moment','Get announcements, countdowns and event updates across KORA’s official social pages.']
];

export default function KoraLivePage() {
  return <main>
    <section className="subHero" style={{padding:'clamp(70px,10vw,130px) 6vw',background:'radial-gradient(circle at 75% 15%,rgba(210,166,72,.2),transparent 35%),linear-gradient(135deg,#090a0d,#17110b)'}}>
      <div className="eyebrow">KORA GLOBAL PRESENTS</div><h1 style={{fontSize:'clamp(48px,8vw,100px)',lineHeight:.94,letterSpacing:'-.06em'}}>KORA <span style={{color:'#e4c263'}}>LIVE</span></h1>
      <h2 style={{fontSize:'clamp(22px,3vw,36px)',maxWidth:850}}>The world takes the stage. Your next unforgettable night starts here.</h2>
      <p style={{maxWidth:760}}>A global home for concerts, festivals, artists and live experiences. Discover upcoming events, explore authorised ticket offers and follow the stories behind the music.</p>
      <div className="actions"><Link className="primary" href="/tickets">Explore events & tickets</Link><Link className="secondary" href="/kora-live/join">Join as an artist or promoter</Link><Link className="secondary" href="/kora-live/partners">Partner directory</Link><Link className="secondary" href="/events">Explore KORA events</Link></div>
    </section>
    <section className="section" style={{padding:'65px 6vw'}}><div className="eyebrow">DISCOVER • EXPERIENCE • CONNECT</div><h2 style={{fontSize:'clamp(30px,5vw,54px)'}}>More than a concert channel.</h2><div className="grid two">{pillars.map(([title,body])=><article className="panel" key={title}><h3>{title}</h3><p>{body}</p></article>)}</div></section>
    <section className="section" style={{padding:'20px 6vw 70px'}}><div className="panel"><div className="eyebrow">FOLLOW KORA LIVE</div><h2>Concert news belongs wherever the fans are.</h2><p>Follow KORA GLOBAL’s official social pages for artist announcements, event previews, ticket alerts, countdowns and highlights. Our official account links will be published here once each page has been verified.</p><p><strong>Official social pages are being registered.</strong> We will not direct fans to unverified accounts or ticket sellers.</p><div className="actions"><Link className="primary" href="/tickets">Find upcoming events</Link><Link className="secondary" href="/advertise">Partner with KORA</Link></div></div></section>
    <section className="section" style={{padding:'0 6vw 70px'}}><div className="panel"><h2>For artists, promoters and venues</h2><p>Bring your event to a global discovery and promotion network. KORA can discuss approved event listings, artist features, social campaigns, ticket referrals and licensed broadcast opportunities.</p><div className="actions"><Link className="primary" href="/perform-live">Partner / submit an event</Link><Link className="secondary" href="/advertise/enquiry">Discuss sponsorship</Link></div></div></section>
  </main>;
}
