#!/usr/bin/env bash
set -euo pipefail

APP="edubuild-ecd360"
REMOTE="https://github.com/bevanshelton-netizen/edubuild-ecd360.git"
REF="${1:-release/edu-build-360-deployment}"
MIRROR_ROOT="/var/lib/izakhono-source-mirrors"
SOURCE="$MIRROR_ROOT/$APP"
STATE_DIR="/var/lib/izakhono-deploy"
ENV_FILE="${EDUBUILD_ENV_FILE:-/etc/izakhono/edubuild-ecd360.env}"
CANDIDATE="${APP}-candidate"
STAGING="${APP}-staging"
CANDIDATE_PORT=18116
STAGING_PORT=18115

fail(){ echo "FAIL: $*" >&2; exit 2; }
for cmd in git docker curl node; do command -v "$cmd" >/dev/null 2>&1 || fail "$cmd is required"; done
[[ "$REF" =~ ^[A-Za-z0-9._/-]+$ ]] || fail "unsafe source ref"
mkdir -p "$MIRROR_ROOT" "$STATE_DIR" /etc/izakhono
chmod 0700 "$MIRROR_ROOT" "$STATE_DIR"

# Optional root-owned file may configure the Git credential helper environment.
# It is never copied into the image, build args, logs or receipt.
if [ -s "$ENV_FILE" ]; then
  [ "$(stat -c '%a' "$ENV_FILE")" = "600" ] || fail "EDU-BUILD environment file must be mode 0600"
  set -a
  . "$ENV_FILE"
  set +a
fi

GIT_AUTH=""
if [ -z "${EDUBUILD_GITHUB_TOKEN:-}" ] && command -v gh >/dev/null 2>&1; then
  EDUBUILD_GITHUB_TOKEN="$(gh auth token --hostname github.com 2>/dev/null || true)"
fi
if [ -n "${EDUBUILD_GITHUB_TOKEN:-}" ]; then
  GIT_AUTH="$(node -e 'process.stdout.write(Buffer.from("git:"+process.argv[1]).toString("base64"))' "$EDUBUILD_GITHUB_TOKEN")"
fi
git_source(){
  if [ -n "$GIT_AUTH" ]; then env GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=http.extraHeader GIT_CONFIG_VALUE_0="Authorization: Basic $GIT_AUTH" git "$@"; else git "$@"; fi
}

if [ ! -d "$SOURCE/.git" ]; then
  git_source clone --filter=blob:none "$REMOTE" "$SOURCE" || fail "private EDU-BUILD source mirror could not be authenticated"
fi
[ -z "$(git -C "$SOURCE" status --porcelain)" ] || fail "EDU-BUILD source mirror has local changes"
git_source -C "$SOURCE" remote set-url origin "$REMOTE"
git_source -C "$SOURCE" fetch --quiet origin "$REF" || fail "could not fetch approved EDU-BUILD source ref"
git_source -C "$SOURCE" checkout --detach -q FETCH_HEAD
REVISION="$(git -C "$SOURCE" rev-parse HEAD)"
unset EDUBUILD_GITHUB_TOKEN GIT_AUTH
IMAGE="$APP:owned-staging-$(printf '%s' "$REVISION" | cut -c1-12)"

# The image build runs the repository's complete verification chain.
docker build \
  --label "za.co.edubuild.product=EDU-BUILD 360" \
  --label "za.co.edubuild.commit=$REVISION" \
  --label "za.co.edubuild.channel=owned-private-staging" \
  --build-arg "VITE_DEPLOYMENT_ENV=owned-staging" \
  -t "$IMAGE" "$SOURCE"

docker rm -f "$CANDIDATE" >/dev/null 2>&1 || true
docker run -d --name "$CANDIDATE" -p "127.0.0.1:$CANDIDATE_PORT:8080" "$IMAGE" >/dev/null
cleanup_candidate(){ docker rm -f "$CANDIDATE" >/dev/null 2>&1 || true; }
trap cleanup_candidate EXIT INT TERM

for _ in $(seq 1 60); do
  curl -fsS --max-time 3 "http://127.0.0.1:$CANDIDATE_PORT/healthz" >/dev/null && break
  sleep 2
done
curl -fsS --max-time 5 "http://127.0.0.1:$CANDIDATE_PORT/healthz" >/dev/null || fail "candidate health check failed"
curl -fsS --max-time 5 "http://127.0.0.1:$CANDIDATE_PORT/readyz" >/dev/null || fail "candidate readiness check failed"
curl -fsS --max-time 5 "http://127.0.0.1:$CANDIDATE_PORT/" | grep -Eqi "EDU-BUILD|Edu-Build" || fail "candidate does not serve the expected institution"
READINESS="$(curl -fsS --max-time 5 "http://127.0.0.1:$CANDIDATE_PORT/go-live.json")"
node -e 'const x=JSON.parse(process.argv[1]);if(x.readyForPaidTraffic!==false)process.exit(1)' "$READINESS" || fail "commercial gate is not fail-closed"

OLD_IMAGE=""
if docker container inspect "$STAGING" >/dev/null 2>&1; then
  OLD_IMAGE="$(docker container inspect --format '{{.Config.Image}}' "$STAGING")"
  docker rm -f "$STAGING" >/dev/null
fi
rollback(){
  docker rm -f "$STAGING" >/dev/null 2>&1 || true
  if [ -n "$OLD_IMAGE" ]; then
    docker run -d --restart unless-stopped --name "$STAGING" -p "127.0.0.1:$STAGING_PORT:8080" "$OLD_IMAGE" >/dev/null || true
  fi
}

docker run -d --restart unless-stopped --name "$STAGING" -p "127.0.0.1:$STAGING_PORT:8080" "$IMAGE" >/dev/null || { rollback; fail "staging container failed to start"; }
for _ in $(seq 1 30); do
  curl -fsS --max-time 3 "http://127.0.0.1:$STAGING_PORT/healthz" >/dev/null && break
  sleep 2
done
curl -fsS --max-time 5 "http://127.0.0.1:$STAGING_PORT/healthz" >/dev/null || { rollback; fail "staging health failed; previous image restored"; }
curl -fsS --max-time 5 "http://127.0.0.1:$STAGING_PORT/readyz" >/dev/null || { rollback; fail "staging readiness failed; previous image restored"; }
STAGING_READINESS="$(curl -fsS --max-time 5 "http://127.0.0.1:$STAGING_PORT/go-live.json")"
node -e 'const x=JSON.parse(process.argv[1]);if(x.readyForPaidTraffic!==false)process.exit(1)' "$STAGING_READINESS" || { rollback; fail "commercial gate changed unexpectedly; previous image restored"; }

node - "$STATE_DIR/$APP-owned-staging.json" "$REVISION" "$IMAGE" <<'NODE'
const fs=require('fs');
const [path,revision,image]=process.argv.slice(2);
fs.writeFileSync(path,JSON.stringify({
  schema:'izakhono.external-workload-receipt/v1',
  workload_id:'external-edu-build-ecd360',
  organisation:'EDU-BUILD Institute – Shelton Campuses',
  product:'EDU-BUILD 360',
  revision,image,
  runtime_authority:'IZAKHONO_INFRASTRUCTURE',
  runtime:'isolated-docker-loopback-staging',
  local_url:'http://127.0.0.1:18115',
  health_passed:true,readiness_passed:true,
  dedicated_backend:'not verified; managed Institute backend remains separately gated',
  live_payments_enabled:false,real_student_data_enabled:false,
  public_dns_changed:false,public_traffic_changed:false,
  public_live_claim:false,external_resilience_preserved:true,
  laptop_target:false,platform_to_laptop_traffic:'DENY',
  deployed_at:new Date().toISOString()
},null,2)+'\n',{mode:0o600});
NODE

echo "EDU_BUILD_360_OWNED_STAGING=VERIFIED"
echo "LOCAL_URL=http://127.0.0.1:$STAGING_PORT"
echo "PUBLIC_DNS_CHANGED=false"
echo "PUBLIC_LIVE_CLAIM=false"
