# KORA Broadcast Automation & FAST Channel Blueprint

**Status:** Approved product direction; specification only. This document does not claim that 24/7 automated playout is deployed.

## Direction

Use VPlayed Cloud Playout's publicly described capabilities as a benchmark and build a stronger KORA-controlled broadcast system serving KORA and YHVH Gospel TV as distinct brands. Do not copy VPlayed code, assets, trademarks, UI or proprietary implementation. Do not make VPlayed a mandatory runtime dependency. A licensed VPlayed bridge may be evaluated separately only if commercially justified and replaceable.

## Existing KORA foundation

Repository inspection confirms:
- Next.js App Router, TypeScript and Supabase.
- /admin/schedule already manages live_channels stream URLs and schedule_items programme entries.
- HLS playback dependency and Cloudflare Stream integration references exist.
- Advertising review, creator revenue, launch control and Production Services Desk areas exist.

The current schedule screen is a basic schedule/EPG editor. It is not a continuous playout engine and does not by itself keep a channel on air 24/7.

## Capabilities to build

### 1. Multi-channel master control
- Separate KORA and YHVH channel namespaces, branding, rights, analytics and commercial reporting.
- Channel metadata: name, logo, language, timezone, rating, distribution outputs and status.
- Roles for admin, broadcast operator, scheduler, editor, ad-operations and analyst.
- No cross-brand publishing without explicit content rights and approval.

### 2. Media asset management
- Ingest recorded video, audio, graphics, captions, thumbnails and approved live-feed endpoints.
- Store duration, format, resolution, language, rating, captions, owner, licence territory, rights start/end and permitted platforms.
- Validate assets and transcode to adaptive-bitrate profiles.
- Search, tags, collections, versioning, approval status and media history.
- Quarantine unverified or rights-expired assets.

### 3. Automated scheduling and playout
- Drag-and-drop timeline; daily, weekly, recurring and date-specific schedules.
- Entry types: VOD, live input, ad break, promo, slate/holding card and emergency message.
- Playlist transitions, fixed-time programmes, loops and live-to-VOD fallback.
- Preflight checks for overlaps, missing media, rights expiry, duration mismatch and unavailable sources.
- Automatic gap detection and safe filler so a channel does not go silent.
- Preview/simulate schedules before publishing; versioning and audit trail.
- Store timestamps in UTC; display channel-local time (South Africa default: Africa/Johannesburg).

### 4. Independent continuous playout engine
- Generate continuous HLS output from scheduled VOD and live inputs.
- Maintain continuity across programme transitions and recover from transient source failures.
- Provide slate/standby output when no eligible content is available.
- Run playout independently of the Next.js website; no browser session may be required to keep a channel on air.
- Add redundant workers/outputs and health-based failover before claiming broadcast-grade availability.
- Record as-run logs: planned/actual start and end, source, transition, fallback, errors and operator intervention.

### 5. EPG
- Generate current/upcoming listings from the published schedule.
- Provide stable EPG API and viewer-facing programme guide.
- Include synopsis, artwork, duration, genre, language, rating, premiere/repeat and channel.
- Update on approved schedule changes; preserve historical as-run records separately.

### 6. Advertising and monetisation
- Use KORA's existing advertiser review and funded-campaign controls.
- Schedule ad pods and promos; support SCTE-35 cues where the selected stack supports them.
- Start with approved scheduled ad breaks and delivery logs. Add dynamic/SSAI only after provider, rights, privacy and measurement testing.
- Report spots, delivery, completion and aggregate audience metrics.
- Preserve the creator promise: 90% creator / 10% platform on qualifying creator revenue. Do not silently deduct playout, broadcast or contractor costs from the creator's 90%.
- Production-partner commercial work remains governed by its separate signed agreement.

### 7. Distribution, security and analytics
- First-class KORA web/mobile secure HLS playback.
- Extensible output layer for TV apps, approved aggregators and social destinations. Do not promise carriage on Roku, Samsung TV Plus, Pluto TV, Tubi or other aggregators until technical acceptance, rights and commercial agreements are complete.
- Signed playback access where supported, encrypted transport, private source assets, role-based access and audit logs.
- Check rights windows, territories, music/performer permissions, sponsor restrictions and content classification before scheduling.
- Dashboard: on-air status, current/next programme, source/output health, schedule drift, fallback and recent errors.
- Alerts for stalled output, missing source, schedule gaps, failed transcodes and abnormal playback errors.
- As-run reconciliation and privacy-compliant analytics: starts, watch time, completion, device class and playback failures.

## Phased delivery

**Phase 0 — Verify foundations:** map current schema, player, video-provider adapter, ad system and release controls; resolve stale documentation; define channel rights and output requirements.

**Phase 1 — Operator-grade scheduling:** extend Master Control with channel metadata, media references, entry types, recurrence, preflight validation, schedule versioning, viewer EPG/current-next API, rights checks and schedule-gap warnings.

**Phase 2 — Autonomous playout:** select an owned-first or externally reversible worker architecture after checking infrastructure capacity and cost; build independent playout worker, continuous HLS output, live/VOD transitions, slate fallback, gap-fill, retries, as-run logs and monitored recovery.

**Phase 3 — Ad operations:** scheduled ad pods tied to approved funded campaigns, delivery logs and revenue reconciliation; test dynamic/SSAI before enabling.

**Phase 4 — Distribution and scale:** web/mobile first, then TV apps and aggregator submissions; add multi-CDN, regional redundancy, DRM and advanced analytics when justified.

## Infrastructure rules

- Check IZAKHONO-owned infrastructure first.
- Do not repurpose I-CONNECT or IZAKHONO WebStart databases for KORA.
- Do not pause/delete existing Supabase projects to free capacity without explicit informed authorisation.
- Keep KORA database, media assets, playout workers and secrets isolated.
- External providers must be replaceable. Retain control of source media, metadata, schedules, EPG, configuration and exportable reporting.
- Compare total cost: licence, compute, storage, transcoding, egress, CDN, DRM, monitoring and support.
- This blueprint does not authorise a VPlayed purchase. Before procurement obtain written pricing, deployment topology, source-code/IP terms, support SLA, security documentation, integration scope and exit/export rights.

## 24/7 acceptance gates

Do not describe a channel as 24/7 operational until tests demonstrate:
1. Full schedule execution without an admin browser session.
2. VOD-to-VOD and live-to-VOD transitions.
3. Recovery to fallback after deliberate live-input interruption.
4. No dead air from an empty or broken schedule.
5. Accurate EPG against actual as-run output.
6. Ad insertion only from approved, funded inventory, with logs.
7. Output monitoring and alerts.
8. Playback under realistic web/mobile network conditions.
9. Rights, roles, audit, privacy and content-policy checks.
10. Tested backup/restore and recovery, with operating costs approved.

## VPlayed benchmark references

VPlayed publicly describes EPG, recurring/multi-channel scheduling, VOD-to-linear channels, live inputs, gap filling, ad insertion, SCTE-35, HLS/DASH outputs, security, monitoring and analytics. These are benchmark requirements, not independently verified guarantees about a particular VPlayed deployment.

- https://www.vplayed.com/cloud-playout/
- https://www.vplayed.com/cloud-playout/fast-channel/
- https://www.vplayed.com/cloud-playout/linear/
- https://www.vplayed.com/cloud-playout-solution.php
