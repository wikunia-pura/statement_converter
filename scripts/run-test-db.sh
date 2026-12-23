#!/usr/bin/env bash
# Start FileFunky on the TEST database (macOS) — next to the real app, which keeps
# running on production.
#
#   npm run app:test-db                                   # release/mac-arm64/FileFunky.app, else /Applications
#   npm run app:test-db -- /path/to/FileFunky.app
#   npm run app:test-db -- --remote-debugging-port=9333   # arguments starting with -- go to the app
#   npm run app:test-db -- -g --remote-debugging-port=9333  # -g: start in the background, keep the focus
#
# The test project's URL and publishable key come from the environment
# (SUPABASE_URL, SUPABASE_ANON_KEY) or, when unset, from ~/.config/filefunky/test-db.env:
#
#   SUPABASE_URL=https://<test project ref>.supabase.co
#   SUPABASE_ANON_KEY=sb_publishable_...
#
# That file lives outside the repo on purpose: anything under config/ is packed
# into the app, and a package carrying the test address would start on it.
#
# The app itself sees SUPABASE_URL and runs as a test run: its own data folder
# (~/Library/Application Support/statement-converter-test), its own log (main-test.log), a
# TEST frame and label on screen, no backup to the private repo, no login item.
set -euo pipefail

PRODUCTION_HOST="xyvltgegptamtlzsdjwo.supabase.co"
CONFIG_FILE="${FILEFUNKY_TEST_DB_ENV:-$HOME/.config/filefunky/test-db.env}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ "$(uname)" != "Darwin" ]]; then
  echo "This launcher is for macOS. Elsewhere set SUPABASE_URL and SUPABASE_ANON_KEY and start the app." >&2
  exit 1
fi

if [[ -z "${SUPABASE_URL:-}" || -z "${SUPABASE_ANON_KEY:-}" ]]; then
  if [[ -f "$CONFIG_FILE" ]]; then
    # Only the two variables, read as plain KEY=value lines (no shell evaluation).
    while IFS='=' read -r key value || [[ -n "$key" ]]; do
      value="${value%$'\r'}"
      value="${value#\"}"; value="${value%\"}"
      value="${value#\'}"; value="${value%\'}"
      case "$key" in
        SUPABASE_URL) [[ -z "${SUPABASE_URL:-}" ]] && SUPABASE_URL="$value" ;;
        SUPABASE_ANON_KEY) [[ -z "${SUPABASE_ANON_KEY:-}" ]] && SUPABASE_ANON_KEY="$value" ;;
      esac
    done < "$CONFIG_FILE"
  fi
fi

if [[ -z "${SUPABASE_URL:-}" || -z "${SUPABASE_ANON_KEY:-}" ]]; then
  echo "No test database configured: set SUPABASE_URL and SUPABASE_ANON_KEY, or write them to $CONFIG_FILE" >&2
  exit 1
fi
if [[ ! "$SUPABASE_URL" =~ ^https?://[^/]+/?$ ]]; then
  echo "SUPABASE_URL does not look like a project URL (https://<ref>.supabase.co): $SUPABASE_URL" >&2
  exit 1
fi
url_lower="$(printf '%s' "$SUPABASE_URL" | tr '[:upper:]' '[:lower:]')"
if [[ "$url_lower" == *"$PRODUCTION_HOST"* ]]; then
  echo "SUPABASE_URL is the PRODUCTION project — refusing. Use the test project's URL." >&2
  exit 1
fi

APP=""
APP_ARGS=()
OPEN_FLAGS=(-n)
for arg in "$@"; do
  if [[ "$arg" == "-g" ]]; then
    OPEN_FLAGS+=(-g)
  elif [[ "$arg" == --* ]]; then
    APP_ARGS+=("$arg")
  elif [[ -z "$APP" ]]; then
    APP="$arg"
  else
    echo "Unexpected argument: $arg" >&2
    exit 1
  fi
done
if [[ -z "$APP" ]]; then
  for candidate in "$REPO_ROOT/release/mac-arm64/FileFunky.app" "$REPO_ROOT/release/mac/FileFunky.app" "/Applications/FileFunky.app"; do
    if [[ -d "$candidate" ]]; then APP="$candidate"; break; fi
  done
fi
if [[ -z "$APP" || ! -d "$APP" ]]; then
  echo "FileFunky.app not found${APP:+: $APP}. Build one (npm run package:mac) or pass its path." >&2
  exit 1
fi

# A build from before the test mode would take SUPABASE_URL but keep the REAL data
# folder: the test data's snapshot would become the newest backup there, next to the
# real session and settings. Only a build that has the test mode is started.
RESOURCES="$APP/Contents/Resources"
if ! { [[ -f "$RESOURCES/app/dist/main/main/testDatabaseMode.js" ]] ||
       { [[ -f "$RESOURCES/app.asar" ]] && LC_ALL=C grep -q -a 'testDatabaseMode.js' "$RESOURCES/app.asar"; }; }; then
  echo "$APP is a build without the test database mode — refusing (it would mix the test data into the real app's folder)." >&2
  echo "Build this branch first (npm run package:mac), or pass the path of a build that has it." >&2
  exit 1
fi

echo "Starting $APP on the test database $SUPABASE_URL"
# -n: a new instance even while the real app runs (the test run's data folder,
# and so its single-instance lock, is its own).
if (( ${#APP_ARGS[@]} )); then
  open "${OPEN_FLAGS[@]}" "$APP" --env "SUPABASE_URL=$SUPABASE_URL" --env "SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY" --args "${APP_ARGS[@]}"
else
  open "${OPEN_FLAGS[@]}" "$APP" --env "SUPABASE_URL=$SUPABASE_URL" --env "SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY"
fi
