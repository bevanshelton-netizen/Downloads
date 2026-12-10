# IZA-TV — International Visual Identity & Viewer Experience

**Status:** Viewer shell implemented at `IZA-TV/viewer/`; service integration, content publication and release acceptance remain outstanding. This is not evidence of a public launch.  
**Product promise:** Africa. Our Stories. Our Screens. Our World.

## 1. Creative direction

Build IZA-TV as a premium, globally credible African entertainment destination. The visual language should feel like a leading international streaming service while remaining unmistakably rooted in contemporary African film, television, music, fashion, landscapes and storytelling.

The experience is cinematic, editorial, confident and image-led—not a generic SaaS dashboard, not a copied Eros/Netflix interface, and not a collage of unrelated stock photography.

### Core visual principles
- Large, cinematic key art with intentional negative space for readable titles and actions.
- Deep ink/charcoal surfaces, warm ivory text and restrained metallic-gold accents; use vivid colour from the actual content artwork rather than forcing every title into one palette.
- Clear hierarchy: featured premiere, continue watching, live now, new releases, curated collections and channel guide.
- Distinct artwork treatment for films, series, documentaries, music and live events.
- Responsive layouts designed mobile-first, then expanded for desktop and connected-TV viewing.
- Motion is purposeful: subtle poster lift, soft transitions, restrained light sweeps and reduced-motion alternatives.
- Never let decorative effects delay playback, hide controls or compromise accessibility.

## 2. Typography and layout

- Display/headline: a distinctive geometric display face such as Syne, used selectively for brand statements and campaign headings.
- Interface/body: Plus Jakarta Sans or a similarly legible modern sans-serif.
- Use a consistent type scale, comfortable line-height and strong contrast.
- Use wide cinematic hero art (16:9 or wider), landscape title cards, portrait poster cards and square artist/creator tiles where appropriate.
- Establish consistent spacing, radii, grid alignment, focus states and button hierarchy.
- Keep player controls familiar, high-contrast and usable with touch, keyboard, remote and screen reader.

## 3. Viewer experience

### Home
1. Premium featured title or premiere with artwork, concise synopsis, age rating, language/subtitle details and clear Play / Details actions.
2. Live Now rail with a truthful on-air indicator and direct tune-in.
3. Continue Watching, shown only when viewing history is enabled and available.
4. New & Noteworthy.
5. Films, Series, Documentaries, Music & Performance, Family and Live Events collections.
6. Curated editorial collections with named curators or clear editorial rationale.
7. A visible channel/TV guide entry point.

### Discovery
- Search by title, performer, director, genre, language, country/region and collection.
- Filters must reflect actual catalogue metadata.
- Empty states should explain what is available and offer useful navigation; never fabricate catalogue results.

### Title details
- Artwork, title, synopsis, release year, duration/episode count, language, subtitles, age classification, credits and rights-appropriate availability.
- Clearly distinguish Play, Resume, Watch Trailer, Rent, Subscribe or Event Access according to actual entitlement.
- Show no price, rating, award, cast credit or availability claim unless verified in the catalogue.

### Player
- Adaptive playback where supported, captions/subtitles, audio selection, playback speed where appropriate, accessible controls and graceful error recovery.
- Display clear loading, buffering, offline, expired-rights and unavailable states.
- No autoplay with sound; respect user preferences and device accessibility settings.

### Linear TV / 24-hour channels
- Live Now and EPG schedule with current/next programme, localised time and channel identity.
- Show “Live” only when a verified stream is actively available.
- A schedule listing is not proof of live output. Never show a 24/7 badge until continuous playout is independently accepted.

## 4. Editorial imagery and artwork rules

The quality of the image library is a first-class product requirement.

- Use official, rights-cleared title key art, approved stills, commissioned photography, licensed editorial imagery or original generated campaign artwork where appropriate.
- Never use random stock imagery as a substitute for a real film, artist, performer, cast member, event or product.
- Never fabricate film posters, actor likenesses, programme stills, festival laurels, awards, critic quotes, audience numbers or partner logos.
- Do not generate artwork that imitates a living artist's distinctive style or misrepresents a real production.
- Preserve supplied title artwork and creator-approved assets without unapproved alteration.
- Every asset must have a source, owner/licensor, permitted territories, permitted media, start/end dates, attribution requirements and replacement/expiry action in the asset register.
- Rights expiry must remove artwork and associated title promotion from discovery and scheduled campaigns.
- Supply responsive image sizes and modern formats (AVIF/WebP where supported), with a suitable fallback.
- Use descriptive alt text for meaningful artwork; decorative imagery should not create redundant screen-reader output.
- Provide deliberate crops per breakpoint; do not stretch or crop faces, logos or title treatments carelessly.
- Use blur-up or skeleton loading only when it does not create layout shift or obscure the artwork.

## 5. Brand and content separation

IZA-TV has its own identity and editorial voice. Shared technical services do not merge brands or catalogues.

- KORA Network / KORA TV retain their own brand, catalogue, agreements, customers and revenue.
- YHVH Gospel TV retains its own faith-led identity, schedule, catalogue, agreements and revenue.
- Allegro Vibez / Allegro Studios retain their own music and production identities.
- Ubuntu Folk retains its independent cultural mandate and governance.
- Cross-brand content appears on IZA-TV only under explicit, documented rights and editorial approval.
- Do not reuse another brand's logo, colour system or campaign artwork as IZA-TV branding.

## 6. Accessibility and quality

Target WCAG 2.2 AA across viewer and operator surfaces:
- Keyboard and remote navigation with visible focus.
- Semantic headings, landmarks, labels and control names.
- Sufficient text and control contrast.
- Captions and subtitles where supplied; accessible audio-description metadata where available.
- Reduced-motion support and no essential information conveyed only by colour.
- Touch targets sized for mobile use.
- Responsive reflow without horizontal page scrolling at common phone widths.
- Useful error messages and recovery paths.
- Test on low-bandwidth connections and modest Android devices as well as desktop and TV layouts.

Performance targets:
- Avoid shipping full-resolution hero images to small screens.
- Lazy-load below-the-fold artwork.
- Reserve image dimensions to prevent layout shift.
- Keep the first meaningful screen responsive while artwork loads.
- Do not block playback on analytics, marketing scripts or decorative animation.

## 7. Operator and content studio surfaces

The operator control plane should be visually distinct from the public viewer experience: calm, precise, data-dense and task-oriented.

Core workspaces:
- Content library and asset register.
- Ingest, transcode and quality-control status.
- Rights, territory and expiry calendar.
- Channel schedule, EPG and playout health.
- Campaigns and ad-break approvals.
- Partner, creator and licensing records.
- As-run logs, playback health and incident history.
- Revenue, entitlement and reconciliation reporting.

Dangerous actions (publish, schedule, remove, rights override, emergency slate, commercial change) require explicit confirmation, role checks and audit history.

## 8. Current implementation snapshot

The first responsive IZA-TV viewer shell has been committed in `viewer/index.html`, `viewer.css` and `viewer.js`. It includes the IZA-TV wordmark, cinematic abstract hero artwork, discovery category tiles, Films/Series/Music sections, Live TV and channel-guide status panels, responsive navigation, accessible search dialog and empty catalogue states. No real title artwork or programme cards are fabricated. The abstract visual artwork is original CSS composition, not a claim to depict a real film, performer or production.

The shell is not yet connected to identity, a rights-filtered catalogue, playback authorisation, media manifests, EPG or payments. Existing KORA OTT services are potential shared technical providers only; they must first demonstrate tenant/brand isolation and an approved IZA-TV adapter. KORA remains a separate brand and its customer/catalogue records must not leak into IZA-TV.

## 9. Implementation acceptance checklist

- [ ] IZA-TV logo and visual identity are used consistently without borrowing another portfolio brand.
- [x] Initial viewer shell has a distinctive cinematic hero and responsive editorial sections; real content rails remain gated on approved catalogue integration.
- [ ] Film, series, documentary, music, live-event and channel cards use appropriate aspect ratios.
- [ ] All artwork has a rights/asset-register reference and expiry handling.
- [ ] No fabricated catalogue entries, awards, reviews, ratings or availability claims.
- [x] Responsive web and mobile navigation implemented; desktop/TV browser testing remains outstanding.
- [ ] Keyboard, screen-reader, contrast and reduced-motion checks pass (implementation includes focus and reduced-motion support; formal audit pending).
- [ ] Image loading does not cause material layout shift.
- [ ] Viewer playback and linear channel status are driven by real service state, not static design labels.
- [ ] Operator controls are role-protected and audited.
- [ ] Design and application tests pass before the product is promoted.
- [ ] Public route, media playback, security, backup/restore and rollback are independently verified before launch.

**Release rule:** This document defines the intended experience. It does not certify implementation, content rights, playback, 24/7 playout, infrastructure health or public availability.
