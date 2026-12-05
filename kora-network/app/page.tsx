import Image from 'next/image';
import Link from 'next/link';
import ShareButton from '@/components/ShareButton';
import styles from './home.module.css';

const menu = [
  ['HOME', '/', '⌂'],
  ['WATCH FREE', '/open-africa', '▶'],
  ['OPEN LIBRARY', '/open-library', '▤'],
  ['MOVIES & SERIES', '/watch', '🎬'],
  ['MUSIC', '/music', '♫'],
  ['TOUR2SCREEN', '/tour2screen', '◎'],
  ['KORA LIVE', '/kora-live', '◉'],
  ['ARTISTS & PROMOTERS', '/kora-live/partners', '★'],
  ['TICKETS', '/tickets', '▣'],
  ['MEMBERSHIP', '/membership', '◇'],
  ['KIDS', '/kids', '●'],
  ['CHANNELS & LIVE TV', '/live', '◉'],
  ['CREATORS', '/creators', '✦'],
  ['PERFORM LIVE', '/perform-live', '♫'],
  ['KORA STUDIO', '/studio', '✧'],
  ['ADVERTISE', '/advertise', '↗'],
  ['PARTNERS', '/partners', '⇄'],
  ['BROWSE BY COUNTRY', '/global', '◎'],
  ['PROFILE / ACCOUNT', '/account', '○'],
];

const offeringIcons = {
  movies: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 5v14M17 5v14M3 10h4M17 10h4M3 15h4M17 15h4" /><path d="m10 9 5 3-5 3z" /></>,
  music: <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
  kids: <><path d="M12 3 14 8l5-2-2 5 5 2-5 2 2 5-5-2-2 5-2-5-5 2 2-5-5-2 5-2-2-5 5 2z" /><circle cx="12" cy="13" r="2" /></>,
  live: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><path d="m10 9 5 3-5 3z" /></>,
  free: <><path d="M12 3v18M3 12h18" /><path d="m7 7 10 10M17 7 7 17" /></>,
  library: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z" /><path d="M4 16.5A2.5 2.5 0 0 1 6.5 14H20M8 7h8M8 10h6" /></>,
  tour: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
  ticket: <><path d="M4 7a2 2 0 0 0 0 4v2a2 2 0 0 0 0 4h16v-4a2 2 0 0 1 0-4V5H4z" /><path d="M13 5v2M13 11v2M13 17v2" /></>,
  membership: <><path d="m12 2 8 4v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6z" /><path d="m8 12 3 3 5-6" /></>,
  artists: <><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4 5" /></>,
  creators: <><path d="m12 3 2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" /><path d="m19 15 1.2 2.8L23 19l-2.8 1.2L19 23l-1.2-2.8L15 19l2.8-1.2z" /></>,
  perform: <><path d="M4 19V5l16 7z" /><path d="M4 5v14" /></>,
  studio: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 8h10M7 12h4M7 16h7M16 12l2 2-2 2" /></>,
  advertise: <><path d="M3 11v2a2 2 0 0 0 2 2h2l10 5V4L7 9H5a2 2 0 0 0-2 2z" /><path d="m7 15 2 5h4l-2-6M20 9l2-2M20 15l2 2" /></>,
  partners: <><circle cx="8" cy="8" r="3" /><circle cx="16" cy="16" r="3" /><path d="M10 10l4 4M14 5h5v5M19 5l-5 5M5 14v5h5" /></>
};

function OfferingIcon({ name }: { name: keyof typeof offeringIcons }) {
  return <span className={styles.offeringIcon}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{offeringIcons[name]}</svg></span>;
}

const networkCards = [
  { number: '01', label: 'MOVIES', icon: 'movies', text: 'One home for African films and screen stories — all film categories gathered here.', href: '/watch', sub: ['FEATURE FILMS', 'SERIES', 'DOCUMENTARIES', 'AFRICAN CLASSICS', 'ORIGINALS', 'SHORT FILMS', 'INDEPENDENT CINEMA'] },
  { number: '02', label: 'MUSIC', icon: 'music', text: 'Amapiano, Afrobeats, gospel, Afrohouse, artists, albums and performances.', href: '/music' },
  { number: '03', label: 'KIDS', icon: 'kids', text: 'Safe, intelligent and joyful programming for African children and families.', href: '/kids' },
  { number: '04', label: 'CHANNELS & LIVE TV', icon: 'live', text: 'A growing home for African channels, broadcasters, live programmes and premieres.', href: '/live' },
  { number: '05', label: 'WATCH FREE', icon: 'free', text: 'Discover free-to-view African programming and open-access experiences.', href: '/open-africa' },
  { number: '06', label: 'OPEN LIBRARY', icon: 'library', text: 'Explore the open collection and discover more African stories.', href: '/open-library' },
  { number: '07', label: 'TOUR2SCREEN', icon: 'tour', text: 'Connect live tours, performances and audiences with screen experiences.', href: '/tour2screen' },
  { number: '08', label: 'KORA LIVE', icon: 'live', text: 'International concerts, festivals, artists and authorised live experiences.', href: '/kora-live' },
  { number: '09', label: 'TICKETS', icon: 'ticket', text: 'Find ticketed KORA events and authorised live experiences.', href: '/tickets' },
  { number: '10', label: 'MEMBERSHIP', icon: 'membership', text: 'Explore membership access and ways to support the KORA network.', href: '/membership' },
  { number: '11', label: 'ARTISTS & PROMOTERS', icon: 'artists', text: 'A dedicated route for artists, promoters and event partners.', href: '/kora-live/partners' },
  { number: '12', label: 'CREATORS', icon: 'creators', text: 'Build a profile, grow an audience and develop your own channel.', href: '/creators' },
  { number: '13', label: 'PERFORM LIVE', icon: 'perform', text: 'Bring your performance to KORA and reach audiences beyond the stage.', href: '/perform-live' },
  { number: '14', label: 'KORA STUDIO', icon: 'studio', text: 'Tools and creative services for producing and growing content.', href: '/studio' },
  { number: '15', label: 'ADVERTISE', icon: 'advertise', text: 'Reach audiences through KORA brand and advertising opportunities.', href: '/advertise' },
  { number: '16', label: 'PARTNERSHIPS', icon: 'partners', text: 'Work with KORA as a broadcaster, rights holder or strategic partner.', href: '/partners' },
];

const countries = ['SOUTH AFRICA', 'NIGERIA', 'GHANA', 'KENYA', 'ZIMBABWE', 'TANZANIA', 'CAMEROON', 'DRC', 'ETHIOPIA', 'SENEGAL', 'AFRICA & DIASPORA'];

export default function Home() {
  return (
    <main className={styles.page} id="main-content">
      <header className={styles.topbar}>
        <Link href="/" className={styles.brand} aria-label="KORA Stream Africa home">
          <span className={styles.brandOrb}>K</span>
          <span className={styles.brandWords}><b>KORA</b><em>STREAM</em><small>AFRICA</small></span>
        </Link>

        <nav className={styles.desktopNav} aria-label="KORA navigation">
          {menu.slice(0, 8).map(([label, href]) => <Link href={href} key={label}>{label}</Link>)}
        </nav>

        <div className={styles.actions}>
          <Link href="/account" className={styles.profile} aria-label="Profile / Account">○</Link>
          <details className={styles.mobileMenu}>
            <summary aria-label="Open KORA menu">☰</summary>
            <div className={styles.menuPanel}>
              <div className={styles.menuHeading}>KORA <span>STREAM AFRICA</span></div>
              {menu.map(([label, href, icon]) => <Link href={href} key={label}><span>{icon}</span>{label}</Link>)}
            </div>
          </details>
        </div>
      </header>

      <section className={styles.hero}>
        <Image src="/images/kora-hero-entertainment.webp" alt="African entertainment and culture on KORA Stream Africa" fill priority sizes="100vw" className={styles.heroImage} />
        <div className={styles.heroShade} />
        <div className={styles.heroContent}>
          <p className={styles.kicker}>AFRICAN-FIRST • GLOBAL-READY</p>
          <h1>KORA<br /><span>STREAM AFRICA</span></h1>
          <p className={styles.heroLead}>A digital entertainment network built around Africa — its people, stories, music, languages, cultures, creators and audiences.</p>
          <div className={styles.heroActions}>
            <Link href="/open-africa" className={styles.primary}>EXPLORE KORA FREE</Link>
            <Link href="#network" className={styles.secondary}>SEE ALL OFFERINGS</Link>
          </div>
          <p className={styles.heroNote}>NOT ANOTHER MOVIE APP.</p>
        </div>
        <div className={styles.heroRail} aria-hidden="true"><span>WATCH</span><span>LISTEN</span><span>CREATE</span><span>GO LIVE</span><span>CONNECT</span></div>
      </section>

      <section className={styles.statement}>
        <div className={styles.statementMark}>K</div>
        <div><p className={styles.kicker}>THE KORA DIFFERENCE</p><h2>KORA is a <em>network</em>, not a catalogue.</h2><p>We are not building a platform that simply places rows of titles on a screen. KORA brings the African entertainment ecosystem together: television, film, music, live channels, creators, children, countries, partners and the people who make the culture move.</p></div>
      </section>

      <section className={styles.network} id="network">
        <div className={styles.sectionHead}><div><p className={styles.kicker}>THE FRONT DOOR</p><h2>Choose your world.</h2></div><p>Everything important is visible from the landing page. No hunting. No Netflix imitation. KORA tells visitors what the network is from the first screen.</p></div>
        <div className={styles.networkGrid}>
          {networkCards.map((item) => <Link href={item.href} className={styles.networkCard} key={item.label}>
            <span className={styles.cardNumber}>{item.number}</span>
            <OfferingIcon name={item.icon as keyof typeof offeringIcons} />
            <div className={styles.cardCopy}><h3>{item.label}</h3><p>{item.text}</p>
              {'sub' in item && <div className={styles.movieSubcategories}>{item.sub?.map((category) => <span key={category}>{category}</span>)}</div>}
            </div>
            <b>EXPLORE →</b>
          </Link>)}
        </div>
      </section>

      <section className={styles.countryBand}>
        <div><p className={styles.kicker}>BROWSE BY COUNTRY</p><h2>Africa is not one story.</h2><p>Discover entertainment by country, language, culture and region. KORA gives every market a visible place in the network.</p><Link href="/global" className={styles.primary}>BROWSE AFRICA →</Link></div>
        <div className={styles.countryGrid}>{countries.map((country, i) => <Link href="/global" key={country}><span>{String(i + 1).padStart(2, '0')}</span>{country}<b>→</b></Link>)}</div>
      </section>

      <section className={styles.partnerSection}>
        <div className={styles.partnerCard}><p className={styles.kicker}>PARTNER WITH KORA</p><h2>Build the African entertainment economy with us.</h2><p>For broadcasters, brands, rights holders, institutions, distributors and strategic partners.</p><Link href="/partners">PARTNER WITH KORA →</Link><Link href="/advertise">ADVERTISE WITH KORA →</Link></div>
        <div className={styles.partnerCard}><p className={styles.kicker}>SUBMIT YOUR FILM</p><h2>Your story deserves a route to an audience.</h2><p>Bring African film and original storytelling into the KORA ecosystem for consideration.</p><Link href="/partners">SUBMIT YOUR FILM →</Link></div>
      </section>

      <section className={styles.liveSection}>
        <div className={styles.liveCopy}><p className={styles.kicker}>LIVE TV • CHANNELS</p><h2>Television without borders.</h2><p>KORA is designed to grow beyond on-demand viewing into channels, live programming, events and broadcast partnerships.</p><Link href="/live" className={styles.secondary}>OPEN LIVE TV →</Link></div>
        <div className={styles.liveDial}><div className={styles.dialCenter}>KORA<br /><span>LIVE</span></div><i className={styles.tickOne}>01</i><i className={styles.tickTwo}>24</i><i className={styles.tickThree}>LIVE</i><i className={styles.tickFour}>AFRICA</i></div>
      </section>

      <section className={styles.creatorSection}>
        <div><p className={styles.kicker}>CREATORS</p><h2>From creator to channel.</h2><p>KORA gives African creators a path beyond posting: identity, audience, video, music, live experiences, events, commerce and community. We are building a creator economy where partner revenue is transparently attributed and rewards are funded only from cleared revenue.</p><Link href="/creators" className={styles.primary}>BUILD YOUR KORA WORLD →</Link></div>
        <div className={styles.creatorList}><div>PROFILE <span>YOUR IDENTITY →</span></div><div>CHANNEL <span>YOUR AUDIENCE →</span></div><div>LIVE <span>YOUR MOMENT →</span></div><div>COMMERCE <span>YOUR BUSINESS →</span></div></div>
      </section>

      <section className={styles.finalCta}>
        <p className={styles.kicker}>WELCOME TO KORA</p>
        <h2>AFRICA HAS A<br /><em>HOME ON SCREEN.</em></h2>
        <p>Movies. Series. Music. Kids. Channels. Live TV. Countries. Creators. Partners. Stories.</p>
        <div className={styles.heroActions}><Link href="/watch" className={styles.primary}>WATCH NOW</Link><Link href="/account" className={styles.secondary}>PROFILE / ACCOUNT</Link><ShareButton title="KORA Stream Africa" text="Discover KORA — African entertainment, live TV, music, creators and stories." className={styles.secondary} /></div>
      </section>
    </main>
  );
}
