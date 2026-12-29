#!/usr/bin/env bash
# The local TEST database: a Supabase stack in Docker on this Mac, filled with a
# copy of production. See docs/TEST_DATABASE.md.
#
#   npm run test-db:start        # start Docker (Colima) and the local Supabase, write ~/.config/filefunky/test-db.env
#   npm run test-db:sync         # copy production into it: dump (read-only) → wipe local → restore
#   npm run test-db:sync -- --keep-dump   # restore the last dump again, without reading production
#   npm run test-db:sync -- --no-files    # the database only, not the files in Storage
#   npm run test-db:files        # only copy the Storage files that are new since the last copy
#   npm run test-db:sql -- supabase/x.sql   # run a migration on the local database (try it before production)
#   npm run test-db:status       # what runs, where, and when the copy was taken
#   npm run test-db:stop         # stop the local Supabase (its data stays); --all also stops Colima
#   npm run test-db:set-prod-url # store the production connection string in the macOS Keychain
#
# Production is only ever READ: the database by `supabase db dump`, the Storage
# files by GET with the signed-in production app's token. Everything written goes
# to the local containers.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKDIR="$REPO_ROOT/testdb"
PROJECT_ID="filefunky-test"
DB_CONTAINER="supabase_db_$PROJECT_ID"
STORAGE_CONTAINER="supabase_storage_$PROJECT_ID"
PRODUCTION_URL="https://xyvltgegptamtlzsdjwo.supabase.co"
PRODUCTION_PUBLISHABLE_KEY="sb_publishable_7iJwmFOM5lUI4tOTzbYLcg_VVOS5CXF"
# The installed (production) app's session: its access token reads production Storage.
PRODUCTION_SESSION_FILE="$HOME/Library/Application Support/statement-converter/supabase-session.json"
PRODUCTION_REF="xyvltgegptamtlzsdjwo"
KEYCHAIN_SERVICE="filefunky-prod-db"
CONFIG_FILE="${FILEFUNKY_TEST_DB_ENV:-$HOME/.config/filefunky/test-db.env}"
# Dumps hold production data (people, accounts, the app_config secrets): outside
# the repo, readable by this user only.
STATE_DIR="${FILEFUNKY_TEST_DB_DIR:-$HOME/Library/Application Support/filefunky-test-db}"
DUMP_DIR="$STATE_DIR/dump"
KEEP_DUMPS=2

say() { printf '\033[1m%s\033[0m\n' "$*"; }
die() { printf 'test-db: %s\n' "$*" >&2; exit 1; }

supa() { supabase --workdir "$WORKDIR" "$@"; }

require_tools() {
  local missing=()
  for tool in colima docker supabase; do command -v "$tool" >/dev/null || missing+=("$tool"); done
  if (( ${#missing[@]} )); then
    die "missing: ${missing[*]} — install with: brew install colima docker supabase/tap/supabase"
  fi
}

# Docker runs in a Colima VM. Started by hand, never as a login item: `brew services`
# would write a plist into ~/Library/LaunchAgents.
ensure_docker() {
  if ! colima status >/dev/null 2>&1; then
    say "Starting Colima (Docker VM)…"
    colima start --vm-type vz --cpu 4 --memory 8 --disk 60
  fi
  docker info >/dev/null 2>&1 || die "Docker does not answer after starting Colima (docker context: $(docker context show 2>/dev/null))."
}

stack_running() { docker ps --format '{{.Names}}' | grep -qx "$DB_CONTAINER"; }

write_env_file() {
  local env url key
  env="$(supa status -o env 2>/dev/null)" || die "supabase status failed — is the stack running?"
  url="$(printf '%s\n' "$env" | sed -n 's/^API_URL="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p')"
  key="$(printf '%s\n' "$env" | sed -n 's/^PUBLISHABLE_KEY="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p')"
  [[ -n "$key" ]] || key="$(printf '%s\n' "$env" | sed -n 's/^ANON_KEY="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p')"
  [[ -n "$url" && -n "$key" ]] || die "could not read API_URL / key from supabase status"
  mkdir -p "$(dirname "$CONFIG_FILE")"
  umask 077
  printf 'SUPABASE_URL=%s\nSUPABASE_ANON_KEY=%s\n' "$url" "$key" > "$CONFIG_FILE"
  echo "Wrote $CONFIG_FILE ($url)"
}

cmd_start() {
  require_tools
  ensure_docker
  if stack_running; then
    echo "Local Supabase already runs."
  else
    say "Starting the local Supabase…"
    supa start
  fi
  write_env_file
  echo "Studio: http://127.0.0.1:54323"
}

cmd_stop() {
  require_tools
  if colima status >/dev/null 2>&1; then
    stack_running && supa stop
    [[ "${1:-}" == "--all" ]] && colima stop
  fi
  echo "Stopped (the database keeps its data in the Docker volume)."
}

prod_url() {
  local url="${FILEFUNKY_PROD_DB_URL:-}"
  [[ -n "$url" ]] || url="$(security find-generic-password -s "$KEYCHAIN_SERVICE" -w 2>/dev/null || true)"
  [[ -n "$url" ]] || die "no production connection string — run: npm run test-db:set-prod-url"
  [[ "$url" == *"$PRODUCTION_REF"* ]] || die "the stored connection string is not the production project ($PRODUCTION_REF)"
  printf '%s' "$url"
}

cmd_set_prod_url() {
  local url
  if [[ -t 0 ]]; then
    printf 'Production connection string (Supabase → Connect → Session pooler, with the password): '
    IFS= read -rs url || true; echo
  else
    IFS= read -r url || true # a pasted value often has no trailing newline
  fi
  url="${url//[$'\r\n\t ']/}"
  [[ "$url" =~ ^postgres(ql)?:// ]] || die "that is not a postgresql:// URI"
  [[ "$url" == *"$PRODUCTION_REF"* ]] || die "the URI does not name the production project ($PRODUCTION_REF)"
  [[ "$url" != *"[YOUR-PASSWORD]"* ]] || die "replace [YOUR-PASSWORD] with the database password"
  [[ ! "$url" =~ :\[[^@]*\]@ ]] || die "the password is still in [brackets] — replace [YOUR-PASSWORD] with the bare password"
  # Checked with the local container's psql when the stack is up (`npm run test-db:start`).
  ! docker ps --format '{{.Names}}' 2>/dev/null | grep -qx "$DB_CONTAINER" \
    || docker exec "$DB_CONTAINER" psql "$url" -At -X -c 'select 1' > /dev/null 2>&1 \
    || die "cannot sign in to production with it — wrong database password? (reset it in Project Settings → Database)"
  security add-generic-password -U -s "$KEYCHAIN_SERVICE" -a "$USER" -l "FileFunky production DB (read for test-db sync)" -w "$url"
  echo "Stored in the Keychain as \"$KEYCHAIN_SERVICE\"."
}

# `supabase db dump` leaves out the schemas Supabase manages (auth, storage), and
# with them what the migrations added there: the triggers on auth.users that keep
# the app_users mirror, and the RLS policies of the Storage buckets. This query,
# run on production, writes them out as DDL to apply after the restore.
MANAGED_SCHEMA_EXTRAS_SQL="
select coalesce(string_agg(stmt, E'\n' order by ord, stmt), '') from (
  select 1 as ord,
         format('drop trigger if exists %I on %s;', t.tgname, t.tgrelid::regclass) || E'\n' ||
         pg_get_triggerdef(t.oid) || ';' as stmt
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid
  join pg_namespace pn on pn.oid = p.pronamespace
  where not t.tgisinternal and n.nspname in ('auth', 'storage') and pn.nspname not in ('auth', 'storage')
  union all
  select 2,
         format('drop policy if exists %I on %I.%I;', policyname, schemaname, tablename) || E'\n' ||
         format('create policy %I on %I.%I as %s for %s to %s%s%s;', policyname, schemaname, tablename,
                permissive, cmd, (select string_agg(quote_ident(r), ', ') from unnest(roles) r),
                coalesce(' using (' || qual || ')', ''), coalesce(' with check (' || with_check || ')', ''))
  from pg_policies
  where schemaname in ('auth', 'storage')
) s"

# psql inside the local database container — the only place a restore may write.
local_psql() {
  docker exec -i -e PGPASSWORD=postgres "$DB_CONTAINER" \
    psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 -X -q "$@"
}

dump_production() {
  local url target tmp
  url="$(prod_url)"
  target="$DUMP_DIR/$(date +%Y-%m-%d_%H%M%S)"
  tmp="$target.partial"
  umask 077
  mkdir -p "$tmp"
  say "Dumping production (read-only)…"
  # The same Postgres major version as production, or the copy is not quite production.
  local prod_major local_major
  prod_major="$(docker exec -e PGCONNECT_TIMEOUT=20 "$DB_CONTAINER" psql "$url" -At -X -c 'show server_version_num' | cut -c1-2)" ||
    die "cannot connect to production — check the connection string (npm run test-db:set-prod-url)"
  local_major="$(local_psql -At -c 'show server_version_num' | cut -c1-2)"
  if [[ "$prod_major" != "$local_major" ]]; then
    echo "Warning: production runs Postgres $prod_major, the local stack $local_major — set db.major_version to $prod_major in testdb/supabase/config.jsonc, then: supabase --workdir testdb stop --no-backup && npm run test-db:sync" >&2
  fi
  supa db dump --remote="$url" --role-only -f "$tmp/roles.sql"
  supa db dump --remote="$url" -f "$tmp/schema.sql"
  supa db dump --remote="$url" --data-only --use-copy -f "$tmp/data.sql" \
    -x storage.buckets_vectors -x storage.vector_indexes
  docker exec "$DB_CONTAINER" psql "$url" -At -X -v ON_ERROR_STOP=1 -c "$MANAGED_SCHEMA_EXTRAS_SQL" > "$tmp/managed-extras.sql"
  mv "$tmp" "$target"
  # Keep the newest few; each one is a full copy of the company's data.
  ls -1d "$DUMP_DIR"/*/ 2>/dev/null | grep -v '\.partial/$' | sort -r | tail -n +$((KEEP_DUMPS + 1)) | while read -r old; do rm -rf "$old"; done
  rm -rf "$DUMP_DIR"/*.partial
  printf '%s' "$target" > "$STATE_DIR/last-dump"
}

# The access token of the production app's signed-in session — read, never
# refreshed (a refresh would rotate the app's token and sign it out). Empty when
# the app is not signed in or the token has (almost) expired.
production_token() {
  [[ -f "$PRODUCTION_SESSION_FILE" ]] || return 0
  SESSION_FILE="$PRODUCTION_SESSION_FILE" node -e '
    const fs = require("fs");
    try {
      const all = JSON.parse(fs.readFileSync(process.env.SESSION_FILE, "utf8"));
      const raw = (all.session ?? all)["sb-xyvltgegptamtlzsdjwo-auth-token"];
      const s = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (s && s.access_token && s.expires_at * 1000 > Date.now() + 120000) process.stdout.write(s.access_token);
    } catch {}
  '
}

cmd_files() {
  require_tools
  stack_running || die "the local Supabase does not run (npm run test-db:start)"
  local list tries=0 token rc out
  list="$(mktemp)"
  trap 'rm -f "$list"' RETURN
  local_psql -At -c "
    select json_build_object('b', bucket_id, 'n', name, 'v', version,
                             'size', (metadata->>'size')::bigint,
                             'mime', metadata->>'mimetype', 'cc', metadata->>'cacheControl')
    from storage.objects order by bucket_id, name" > "$list"
  local count size
  count="$(wc -l < "$list" | tr -d ' ')"
  size="$(local_psql -At -c "select pg_size_pretty(coalesce(sum((metadata->>'size')::bigint), 0)) from storage.objects")"
  say "Storage: $count files, $size in production — copying the ones not here yet…"
  docker cp "$REPO_ROOT/scripts/test-db-files.mjs" "$STORAGE_CONTAINER:/tmp/test-db-files.mjs" >/dev/null
  while :; do
    token="$(production_token)"
    if [[ -z "$token" ]]; then
      echo "No valid production session: open FileFunky (the normal one) signed in, then run: npm run test-db:files" >&2
      return 1
    fi
    set +e
    out="$(docker exec -i -e PROD_URL="$PRODUCTION_URL" -e PROD_APIKEY="$PRODUCTION_PUBLISHABLE_KEY" -e PROD_TOKEN="$token" \
      "$STORAGE_CONTAINER" node /tmp/test-db-files.mjs < "$list")"
    rc=$?
    set -e
    printf '%s\n' "$out"
    # 3: the token expired mid-way. The running app renews its session; take the new one.
    if [[ $rc -eq 3 && $((tries += 1)) -lt 5 ]]; then sleep 5; continue; fi
    return $rc
  done
}

cmd_sync() {
  require_tools
  local keep=false files=true
  for arg in "$@"; do
    case "$arg" in
      --keep-dump) keep=true ;;
      --no-files) files=false ;;
      *) die "unknown option: $arg" ;;
    esac
  done
  cmd_start >/dev/null
  stack_running || die "the local database container $DB_CONTAINER does not run"

  local dump
  if $keep; then
    dump="$(cat "$STATE_DIR/last-dump" 2>/dev/null || true)"
    [[ -n "$dump" && -d "$dump" ]] || die "no earlier dump — run npm run test-db:sync without --keep-dump"
  else
    dump_production
    dump="$(cat "$STATE_DIR/last-dump")"
  fi
  # An interrupted dump must not cost the database it was meant to replace.
  local part
  for part in roles.sql schema.sql data.sql; do
    [[ -r "$dump/$part" ]] || die "the dump $dump has no $part — run npm run test-db:sync without --keep-dump"
  done
  # `db reset` targets the linked project when asked to; this workdir must never be linked.
  [[ ! -f "$WORKDIR/supabase/.temp/project-ref" ]] || die "$WORKDIR is linked to a hosted project — remove supabase/.temp/project-ref there"
  say "Wiping the local database…"
  supa db reset --no-seed --yes >/dev/null   # local by default; this workdir is never linked
  # The reset restarts the API containers; wait for the database to take connections.
  for _ in $(seq 1 60); do local_psql -c 'select 1' >/dev/null 2>&1 && break; sleep 2; done

  say "Restoring $(basename "$dump") into the local database…"
  {
    # Settings of the platform's own roles (supabase_admin, …) are not ours, and the local
    # postgres user may not change them.
    grep -vE '^ALTER ROLE "supabase_[a-z_]+"' "$dump/roles.sql" || true
    cat "$dump/schema.sql"
    echo "SET session_replication_role = replica;"
    cat "$dump/data.sql"
    echo "SET session_replication_role = DEFAULT;"
    if [[ -f "$dump/managed-extras.sql" ]]; then cat "$dump/managed-extras.sql"; fi
  } | local_psql --single-transaction >/dev/null
  local_psql -c "notify pgrst, 'reload schema'" >/dev/null
  date '+%Y-%m-%d %H:%M' > "$STATE_DIR/last-sync"
  printf '%s\n' "$(basename "$dump")" >> "$STATE_DIR/last-sync"

  say "Done."
  local_psql -At -F ' ' -c "
    select 'users:', count(*) from auth.users
    union all select 'history rows:', count(*) from public.history
    union all select 'storage objects:', count(*) from storage.objects"
  echo "Copied: schema, data, accounts (same passwords as production)."
  if $files; then
    cmd_files || echo "The files were not (all) copied — the database is in place; run npm run test-db:files later." >&2
  fi
}

cmd_sql() {
  require_tools
  [[ -n "${1:-}" && -f "$1" ]] || die "usage: npm run test-db:sql -- <file.sql>"
  stack_running || die "the local Supabase does not run (npm run test-db:start)"
  local_psql --single-transaction < "$1"
  local_psql -c "notify pgrst, 'reload schema'" >/dev/null
  echo "Ran $1 on the local test database."
}

cmd_status() {
  require_tools
  if ! colima status >/dev/null 2>&1; then echo "Colima: stopped"; return; fi
  echo "Colima: running"
  if stack_running; then
    echo "Local Supabase: running — API http://127.0.0.1:54321, Studio http://127.0.0.1:54323"
  else
    echo "Local Supabase: stopped (npm run test-db:start)"
  fi
  if [[ -f "$STATE_DIR/last-sync" ]]; then
    echo "Copy of production taken: $(head -1 "$STATE_DIR/last-sync") (dump $(sed -n 2p "$STATE_DIR/last-sync"))"
  else
    echo "Never synced (npm run test-db:sync)"
  fi
  if security find-generic-password -s "$KEYCHAIN_SERVICE" >/dev/null 2>&1; then
    echo "Production connection string: in the Keychain"
  else
    echo "Production connection string: missing (npm run test-db:set-prod-url)"
  fi
}

case "${1:-}" in
  start) cmd_start ;;
  stop) shift; cmd_stop "$@" ;;
  sync) shift; cmd_sync "$@" ;;
  files) cmd_files ;;
  sql) shift; cmd_sql "$@" ;;
  status) cmd_status ;;
  set-prod-url) cmd_set_prod_url ;;
  *) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
