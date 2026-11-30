#!/usr/bin/env bash
# Build dist/ the way Vercel does for turon.one, but pointed at the local Supabase
# (proxied by e2e/vercel-sim.mjs as https://api.turon.test).
set -euo pipefail
cd "$(dirname "$0")/.."
export VITE_SUPABASE_URL=https://api.turon.test
export VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0
export VITE_SITE_URL=https://mun.turon.one VITE_ADMIN_URL=https://admin.turon.one VITE_CHAIR_URL=https://chair.turon.one
export VITE_DEBATE_URL=https://debat.turon.one VITE_VIBE_URL=https://vibe.turon.one VITE_HUB_URL=https://turon.one
npm run build
