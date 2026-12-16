#!/usr/bin/env bash
set -euo pipefail

if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "SUPABASE_DB_URL is required." >&2
  exit 1
fi
if ! command -v psql >/dev/null 2>&1; then
  echo "psql is required." >&2
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "node is required to verify the pinned KORA production project." >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

EXPECTED_SUPABASE_REF="$(node -e "const p=require('./production-instance.json'); process.stdout.write(String(p.supabaseProjectRef||''))")"
if [[ -z "$EXPECTED_SUPABASE_REF" ]]; then
  echo "production-instance.json does not contain a Supabase project reference." >&2
  exit 1
fi
if [[ "$SUPABASE_DB_URL" != *"$EXPECTED_SUPABASE_REF"* ]]; then
  echo "Refusing activation: SUPABASE_DB_URL does not identify the pinned KORA production project." >&2
  exit 1
fi

echo "Confirmed database URL identifies pinned KORA project $EXPECTED_SUPABASE_REF."

profiles_exists="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select to_regclass('public.profiles') is not null;")"
if [[ "$profiles_exists" != "t" ]]; then
  echo "KORA schema is absent; performing the guarded fresh-database bootstrap."
  KORA_DB_BOOTSTRAP_CONFIRM="BOOTSTRAP FRESH KORA DATABASE" bash scripts/bootstrap-production-db.sh
else
  echo "KORA schema already exists; verifying it instead of rebuilding it."
fi

version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
if [[ "$version" == "14" ]]; then
  echo "Applying incremental schema 15 live-event application migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/015_live_event_applications.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "15" ]]; then
  echo "Applying incremental schema 16 KORA Tickets migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/016_ticketing_hub.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "16" ]]; then
  echo "Applying incremental schema 17 ticket payment hardening."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/017_ticket_payment_hardening.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "17" ]]; then
  echo "Applying incremental schema 18 artist discovery migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/018_artist_discovery.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "18" ]]; then
  echo "Applying incremental schema 19 ticket settlement engine."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/019_ticket_settlements.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "19" ]]; then
  echo "Applying incremental schema 20 Allegro video handoff migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/020_allegro_video_handoff.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "20" ]]; then
  echo "Applying incremental schema 21 Tour2Screen migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/021_tour2screen.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "21" ]]; then
  echo "Applying incremental schema 22 Music Screen release gate."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/022_music_screen_release_gate.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "22" ]]; then
  echo "Applying incremental schema 23 KORA Partner Gateway."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/023_partner_gateway.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "23" ]]; then
  echo "Applying incremental schema 24 KORA commercial partner pilot."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/024_partner_pilot.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi

if [[ "$version" == "24" ]]; then
  echo "Applying incremental schema 25 KORA LIVE social growth migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/025_kora_live_social_growth.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "25" ]]; then
  echo "Applying incremental schema 26 KORA LIVE marketplace commission migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/026_kora_live_marketplace_commission.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi
if [[ "$version" == "26" ]]; then
  echo "Applying incremental schema 27 KORA LIVE partner applications migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/027_kora_live_partner_applications.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi

if [[ "$version" == "27" ]]; then
  echo "Applying incremental schema 28 evidence-backed partner publication gate."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/028_kora_live_verified_partner_publication.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi

if [[ "$version" == "28" ]]; then
  echo "Applying incremental schema 29 immutable partner verification audit trail."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/029_kora_live_partner_verification_audit.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi

if [[ "$version" == "29" ]]; then
  echo "Applying incremental schema 30 iKhokha ticket checkout and settlement migration."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/030_ikhokha_ticket_checkout_and_settlement.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi

if [[ "$version" == "30" ]]; then
  echo "Applying incremental schema 31 evidence-backed net ticket settlement reconciliation."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/031_ticket_net_settlement_reconciliation.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi

if [[ "$version" == "31" ]]; then
  echo "Applying incremental schema 32 KORA ticket social attribution."
  psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1 -f supabase/032_kora_ticket_social_attribution.sql
  version="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select schema_version from public.platform_release_state where singleton=true;")"
fi

if [[ "$version" != "32" ]]; then
  echo "KORA production database is not at schema version 32: ${version:-missing}." >&2
  exit 1
fi

public_launch="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select public_launch_enabled::text from public.platform_release_state where singleton=true;")"
if [[ "$public_launch" != "false" && "$public_launch" != "f" ]]; then
  echo "Refusing private-beta activation because the database public-launch switch is already enabled." >&2
  exit 1
fi

channel_count="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select count(*) from public.live_channels where is_active=true;")"
if ! [[ "$channel_count" =~ ^[0-9]+$ ]] || (( channel_count < 1 )); then
  echo "KORA production database has no active seeded channel." >&2
  exit 1
fi

release_name="$(psql "$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -c "select release_name from public.platform_release_state where singleton=true;")"
echo "KORA database verified: schema=32, release=${release_name:-unknown}, active_channels=$channel_count, public_launch=false."
