#!/usr/bin/env bash
# Installs this repo's commit-msg gate (scripts/check-assistant-kb.mjs) into the
# shared hooks dir. The global dispatcher (~/.config/git/hooks/dispatch.sh) runs
# `<git-common-dir>/hooks/<name>`, so linked worktrees pick it up without a step.
# Run once per clone (.git/hooks is not versioned).
set -euo pipefail

common="$(git rev-parse --path-format=absolute --git-common-dir)"
mkdir -p "$common/hooks"

cat > "$common/hooks/commit-msg" <<'HOOK'
#!/usr/bin/env bash
# Installed by scripts/install-hooks.sh — Pan Funky knowledge-base gate.
root="$(git rev-parse --show-toplevel)"
[ -f "$root/scripts/check-assistant-kb.mjs" ] || exit 0
exec node "$root/scripts/check-assistant-kb.mjs" "$1"
HOOK
chmod +x "$common/hooks/commit-msg"

echo "commit-msg gate installed in $common/hooks (the global dispatcher finds it from every worktree)"
