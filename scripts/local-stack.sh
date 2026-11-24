#!/usr/bin/env bash
#
# A throwaway LOCAL stack, for a machine that cannot reach the dev database.
#
# Why this exists (2026-11-24): a cloud session had no route to the dev Supabase
# project, so it could not run the app, the E2E users or the measure specs — and
# a UI change that cannot be rendered cannot be checked. This builds everything
# those need on localhost: Postgres and Supabase Auth in Docker, the schema from
# this repo's migrations, the seed data and the gap catalogue. `npm run dev` and
# `npx playwright test` then work exactly as they do against dev.
#
# What it is NOT:
#   - not dev, and not a rehearsal for production. CLAUDE.md's "DEV FIRST, then
#     PROD" is about the hosted dev project; a migration that passed here has
#     only been shown to apply to an empty schema.
#   - not a Prisma migration run. The migrations are applied as plain SQL with
#     psql, so `_prisma_migrations` is never written and `npm run
#     verify:migrations` will not see them. (`.claude/settings.json` denies the
#     Prisma CLI to agents; this script deliberately does not go near it.)
#
# Safety: it only ever talks to 127.0.0.1, and it refuses to replace a `.env` or
# `.env.local` that points anywhere else — pass --force-env to overwrite those.
#
# Usage:  bash scripts/local-stack.sh [--force-env]
#         npm run dev          # then, in another shell
#         PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/opt/pw-browsers/chromium \
#           npx playwright test tests/policyholder-console-clean.spec.ts --project=chromium
#
# Needs: docker, psql, node. Re-runnable: an existing local schema is left alone.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STACK_DIR="${PW_LOCAL_STACK_DIR:-${TMPDIR:-/tmp}/policywallet-local-stack}"
DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
FORCE_ENV=0
[ "${1:-}" = "--force-env" ] && FORCE_ENV=1

for tool in docker psql node npx; do
    command -v "$tool" >/dev/null || { echo "local-stack: '$tool' is required and was not found." >&2; exit 1; }
done
mkdir -p "$STACK_DIR"

# ── 1. Docker ────────────────────────────────────────────────────────────────
if ! docker info >/dev/null 2>&1; then
    echo "local-stack: starting the Docker daemon…"
    (nohup dockerd >"$STACK_DIR/dockerd.log" 2>&1 &)
    for _ in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
    docker info >/dev/null 2>&1 || { echo "local-stack: Docker did not start; see $STACK_DIR/dockerd.log" >&2; exit 1; }
fi

# ── 2. Postgres + Supabase Auth (the app needs nothing else to render) ───────
cd "$STACK_DIR"
[ -f supabase/config.toml ] || npx --yes supabase@latest init --force >/dev/null
npx --yes supabase@latest start \
    -x studio,imgproxy,edge-runtime,logflare,vector,realtime,mailpit,postgres-meta,supavisor,postgrest,storage-api \
    >"$STACK_DIR/start.log" 2>&1 || { tail -20 "$STACK_DIR/start.log" >&2; exit 1; }
STATUS_JSON="$(npx --yes supabase@latest status -o json 2>/dev/null)"
cd "$ROOT"

# ── 3. Schema: this repo's migrations, in order, as plain SQL ────────────────
case "$DB_URL" in
    *@127.0.0.1:*) ;;
    *) echo "local-stack: refusing to apply SQL to a database that is not on 127.0.0.1." >&2; exit 1 ;;
esac
export PGPASSWORD=postgres
if [ "$(psql "$DB_URL" -At -c "select to_regclass('public.policies') is not null")" = "t" ]; then
    echo "local-stack: schema already present — migrations not re-applied."
else
    applied=0
    for dir in $(ls -d "$ROOT"/prisma/migrations/*/ | sort); do
        file="${dir}migration.sql"
        [ -f "$file" ] || continue
        psql "$DB_URL" -q -v ON_ERROR_STOP=1 -1 -f "$file" >"$STACK_DIR/migration.out" 2>&1 || {
            echo "local-stack: migration failed: $dir" >&2; tail -5 "$STACK_DIR/migration.out" >&2; exit 1
        }
        applied=$((applied + 1))
    done
    echo "local-stack: applied $applied migrations."
fi

# ── 4. Env files (gitignored) ────────────────────────────────────────────────
for envfile in .env .env.local; do
    if [ -f "$ROOT/$envfile" ] && [ "$FORCE_ENV" -ne 1 ] && ! grep -q '^DATABASE_URL="\?postgresql://postgres:postgres@127\.0\.0\.1:54322/' "$ROOT/$envfile"; then
        echo "local-stack: $envfile exists and does not point at this local stack. Leaving it alone." >&2
        echo "             Re-run with --force-env to replace it (your current file will be lost)." >&2
        exit 1
    fi
done
STATUS_JSON="$STATUS_JSON" node - "$ROOT" <<'NODE'
const fs = require("fs")
const root = process.argv[2]
const status = JSON.parse(process.env.STATUS_JSON)
const db = "postgresql://postgres:postgres@127.0.0.1:54322/postgres?connection_limit=5&pool_timeout=20"
const env = [
    ["DATABASE_URL", db],
    ["DIRECT_URL", db],
    ["NEXT_PUBLIC_SUPABASE_URL", status.API_URL],
    ["NEXT_PUBLIC_SUPABASE_ANON_KEY", status.ANON_KEY],
    ["SUPABASE_SERVICE_ROLE_KEY", status.SERVICE_ROLE_KEY],
    ["NEXT_PUBLIC_SITE_URL", "http://localhost:3000"],
    ["NEXTAUTH_URL", "http://localhost:3000"],
    // Local-only values. Nothing here is a real secret.
    ["AUTH_SECRET", "local-stack-only-not-a-real-secret"],
    ["NEXTAUTH_SECRET", "local-stack-only-not-a-real-secret"],
    ["UPSTASH_REDIS_REST_URL", "https://dummy.upstash.io"],
    ["UPSTASH_REDIS_REST_TOKEN", "dummy-token"],
    ["RATELIMIT_ALLOW_LOCAL", "1"],
    ["CRON_SECRET", "local"],
    ["AI_SERVICE_TYPE", "mock"],
].map(([key, value]) => `${key}="${value}"`).join("\n") + "\n"
for (const file of [".env", ".env.local"]) fs.writeFileSync(`${root}/${file}`, env)
NODE
echo "local-stack: wrote .env and .env.local for the local stack."

# ── 5. Reference data ────────────────────────────────────────────────────────
[ -d "$ROOT/node_modules/.prisma/client" ] || {
    echo "local-stack: the generated Prisma client is missing — run 'npm ci' (its postinstall generates it), then re-run this script." >&2
    exit 1
}
npx tsx -r dotenv/config prisma/seed.ts >"$STACK_DIR/seed.log" 2>&1 || { tail -10 "$STACK_DIR/seed.log" >&2; exit 1; }
npm run -s align:gap-catalogue -- --apply >"$STACK_DIR/catalogue.log" 2>&1 || { tail -10 "$STACK_DIR/catalogue.log" >&2; exit 1; }
npm run -s verify:gap-catalogue | tail -1

echo "local-stack: ready. Database $DB_URL · Auth ${STATUS_JSON:+http://127.0.0.1:54321} · run 'npm run dev'."
