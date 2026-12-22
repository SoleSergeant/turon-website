#!/usr/bin/env bash
# One-time setup for the end-to-end tests: a LOCAL Supabase with the turon-one schema.
# Never touches the live project. Needs Docker and the Supabase CLI v2 (npm i -g supabase@2).
set -euo pipefail
cd "$(dirname "$0")"
E2E=$(pwd)
MIG="$E2E/../apps/mun/supabase/migrations"
WS="$E2E/.state/supabase"
mkdir -p "$WS"
docker info >/dev/null 2>&1 || { (dockerd > "$E2E/.state/dockerd.log" 2>&1 &); for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done; }

cd "$WS"
[ -f supabase/config.toml ] || supabase init --force >/dev/null
sed -i 's/^project_id.*/project_id = "turontest"/' supabase/config.toml
# Two-step sign-in is on for hosted projects, off in a fresh local one.
sed -i '/^\[auth.mfa.totp\]/,/^\[/ s/ = false/ = true/' supabase/config.toml
sed -i 's|^site_url = .*|site_url = "https://mun.turon.one"|' supabase/config.toml
sed -i 's|^additional_redirect_urls = .*|additional_redirect_urls = ["https://*.turon.one/**", "https://turon.one/**"]|' supabase/config.toml
sed -i 's/^email_sent = .*/email_sent = 1000/; s/^sign_in_sign_ups = .*/sign_in_sign_ups = 10000/; s/^token_verifications = .*/token_verifications = 10000/' supabase/config.toml
supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta >/dev/null

DB=supabase_db_turontest
if [ "$(docker exec $DB psql -U postgres -Atc "select count(*) from pg_proc where proname = 'apply_to_round'")" = "0" ]; then
  # Same order as live; 006 was never applied there.
  for f in $(ls "$MIG"/*.sql | sort); do
    case "$(basename "$f")" in 006_*) continue ;; esac
    docker exec -i $DB psql -U postgres -v ON_ERROR_STOP=1 -q < "$f" >/dev/null
  done
  # Optional: migrations live on other branches (e.g. 072 Telegram sender), passed as extra files.
  for f in "$@"; do docker exec -i $DB psql -U postgres -v ON_ERROR_STOP=1 -q < "$f" >/dev/null; done
  # The rows the migrations create (seasons, form settings, rounds); tests reset to these.
  # Saved only on a fresh database, so test data never ends up in it.
  docker exec $DB pg_dump -U postgres --data-only -n public postgres > "$E2E/.state/baseline.sql" 2>/dev/null
fi
[ -s "$E2E/.state/baseline.sql" ] || { echo "No baseline: remove the turontest stack (supabase stop --no-backup in $WS) and run again." >&2; exit 1; }
echo "Local Supabase ready (API http://127.0.0.1:54321). Next: e2e/build.sh, then npm run test:e2e"
