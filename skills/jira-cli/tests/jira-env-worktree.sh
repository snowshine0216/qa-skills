#!/usr/bin/env bash
# skills/jira-cli/tests/jira-env-worktree.sh
# Tests that jira_env_file() resolves to the main-checkout .env when run
# from inside a git worktree that has no local .env.
# Run: bash skills/jira-cli/tests/jira-env-worktree.sh

set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
JIRA_ENV_SH="$REPO_ROOT/skills/jira-cli/scripts/lib/jira-env.sh"

# Canonicalize temp dir to avoid /var → /private/var symlink mismatch on macOS
_raw_tmp=$(mktemp -d)
TEST_TMPDIR=$(cd "$_raw_tmp" && pwd -P)
unset _raw_tmp
trap 'rm -rf "$TEST_TMPDIR"' EXIT

# Helper: initialise a minimal git repo and copy jira-env.sh into it
setup_main_repo() {
  local main_dir="$1"
  git init -q "$main_dir"
  git -C "$main_dir" config user.email "test@test.com"
  git -C "$main_dir" config user.name  "Test"
  mkdir -p "$main_dir/skills/jira-cli/scripts/lib"
  cp "$JIRA_ENV_SH" "$main_dir/skills/jira-cli/scripts/lib/jira-env.sh"
  git -C "$main_dir" add .
  git -C "$main_dir" commit -q -m "init"
  # Write .env AFTER commit so it is never tracked by git
  printf 'JIRA_API_TOKEN=main-sentinel\nJIRA_BASE_URL=https://example.atlassian.net\n' \
    > "$main_dir/.env"
}

# ── Test 1: worktree finds main-checkout .env ─────────────────────────────────
echo ""
echo "=== 1. jira_env_file() from worktree returns main-checkout .env ==="

MAIN="$TEST_TMPDIR/main"
WKTREE="$TEST_TMPDIR/worktree"

setup_main_repo "$MAIN"
git -C "$MAIN" worktree add -q "$WKTREE"

# No .env in the worktree root — only in the main checkout
result=$(
  unset JIRA_ENV_FILE JIRA_SKILL_REPO_ROOT QA_SKILLS_HOME 2>/dev/null || true
  # shellcheck disable=SC1090
  source "$WKTREE/skills/jira-cli/scripts/lib/jira-env.sh"
  jira_env_file
)

expected="$MAIN/.env"
if [[ "$result" == "$expected" ]]; then
  ok "jira_env_file returns main-checkout .env ($result)"
else
  nok "expected '$expected', got '${result:-<empty>}'"
fi

# ── Test 2: existing repo-root candidate still wins ───────────────────────────
echo ""
echo "=== 2. worktree-root .env wins over main-checkout .env ==="

MAIN2="$TEST_TMPDIR/main2"
WKTREE2="$TEST_TMPDIR/worktree2"

setup_main_repo "$MAIN2"
git -C "$MAIN2" worktree add -q "$WKTREE2"
# Place .env in the worktree root (candidate 2)
printf 'JIRA_API_TOKEN=worktree-sentinel\nJIRA_BASE_URL=https://example.atlassian.net\n' \
  > "$WKTREE2/.env"

result2=$(
  unset JIRA_ENV_FILE JIRA_SKILL_REPO_ROOT QA_SKILLS_HOME 2>/dev/null || true
  # shellcheck disable=SC1090
  source "$WKTREE2/skills/jira-cli/scripts/lib/jira-env.sh"
  jira_env_file
)

expected2="$WKTREE2/.env"
if [[ "$result2" == "$expected2" ]]; then
  ok "worktree-root .env wins over main-checkout .env ($result2)"
else
  nok "expected '$expected2', got '${result2:-<empty>}'"
fi

# ── Test 3: non-worktree case resolves to plain repo-root .env ────────────────
echo ""
echo "=== 3. non-worktree: jira_env_file() returns plain repo-root .env ==="

PLAIN="$TEST_TMPDIR/plain"
git init -q "$PLAIN"
git -C "$PLAIN" config user.email "test@test.com"
git -C "$PLAIN" config user.name  "Test"
mkdir -p "$PLAIN/skills/jira-cli/scripts/lib"
cp "$JIRA_ENV_SH" "$PLAIN/skills/jira-cli/scripts/lib/jira-env.sh"
git -C "$PLAIN" add .
git -C "$PLAIN" commit -q -m "init"
printf 'JIRA_API_TOKEN=plain-sentinel\nJIRA_BASE_URL=https://example.atlassian.net\n' \
  > "$PLAIN/.env"

result3=$(
  unset JIRA_ENV_FILE JIRA_SKILL_REPO_ROOT QA_SKILLS_HOME 2>/dev/null || true
  # shellcheck disable=SC1090
  source "$PLAIN/skills/jira-cli/scripts/lib/jira-env.sh"
  jira_env_file
)

expected3="$PLAIN/.env"
if [[ "$result3" == "$expected3" ]]; then
  ok "non-worktree: returns plain repo-root .env ($result3)"
else
  nok "non-worktree: expected '$expected3', got '${result3:-<empty>}'"
fi

# ── Summary ────────────────────────────────────────────────────────────────────
echo ""
echo "Results: $PASS passed, $FAIL failed"
[[ $FAIL -eq 0 ]] && exit 0 || exit 1
