#!/usr/bin/env bash
# tests/qa-skills-link.sh — Unit tests for qa-skills link command
# Run: bash tests/qa-skills-link.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
QA_SKILLS_BIN="$REPO_ROOT/bin/qa-skills"

# Helper: run _link in an isolated subshell with TEST_HOME as HOME
# Usage: run_link_in <test_home>
run_link_in() {
  local test_home="$1"
  bash -c "
    export HOME='$test_home'
    _QA_SKILLS_TEST_SOURCE=1 source '$QA_SKILLS_BIN'
    _link
  "
}

# ── Test 1: creates ~/.copilot/skills symlink → REPO_ROOT/skills ─────────────
echo ""
echo "=== 1. link creates ~/.copilot/skills symlink ==="
T1=$(mktemp -d)
trap 'rm -rf "$T1"' EXIT
run_link_in "$T1" > /dev/null 2>&1
SKILLS_LINK="$T1/.copilot/skills"
[ -L "$SKILLS_LINK" ] \
  && ok "~/.copilot/skills is a symlink" \
  || nok "~/.copilot/skills is a symlink"
[ "$(readlink "$SKILLS_LINK")" = "$REPO_ROOT/skills" ] \
  && ok "~/.copilot/skills points to REPO_ROOT/skills" \
  || nok "~/.copilot/skills points to REPO_ROOT/skills (got: $(readlink "$SKILLS_LINK" 2>/dev/null))"

# ── Test 2: creates ~/.copilot/agents symlink → REPO_ROOT/.github/agents ─────
echo ""
echo "=== 2. link creates ~/.copilot/agents symlink ==="
AGENTS_LINK="$T1/.copilot/agents"
[ -L "$AGENTS_LINK" ] \
  && ok "~/.copilot/agents is a symlink" \
  || nok "~/.copilot/agents is a symlink"
[ "$(readlink "$AGENTS_LINK")" = "$REPO_ROOT/.github/agents" ] \
  && ok "~/.copilot/agents points to REPO_ROOT/.github/agents" \
  || nok "~/.copilot/agents points to REPO_ROOT/.github/agents (got: $(readlink "$AGENTS_LINK" 2>/dev/null))"

# ── Test 3: creates ~/.copilot/ directory if it doesn't exist ────────────────
echo ""
echo "=== 3. creates ~/.copilot/ when it doesn't exist ==="
T3=$(mktemp -d)
[ ! -d "$T3/.copilot" ] \
  && ok "~/.copilot/ does not exist before link" \
  || nok "~/.copilot/ does not exist before link"
run_link_in "$T3" > /dev/null 2>&1
[ -d "$T3/.copilot" ] \
  && ok "~/.copilot/ created by link" \
  || nok "~/.copilot/ created by link"
rm -rf "$T3"

# ── Test 4: safe to re-run — -sfn does not create spurious nested symlinks ───
echo ""
echo "=== 4. safe to re-run — no spurious nested symlinks ==="
T4=$(mktemp -d)
run_link_in "$T4" > /dev/null 2>&1
[ -L "$T4/.copilot/skills" ] && ok "first run created symlink" || nok "first run created symlink"
if run_link_in "$T4" > /dev/null 2>&1; then
  ok "second run (re-link) succeeds"
else
  nok "second run (re-link) succeeds"
fi
[ -L "$T4/.copilot/skills" ] && ok "symlink still valid after re-run" || nok "symlink still valid after re-run"
[ ! -e "$T4/.copilot/skills/skills" ] \
  && ok "no spurious skills/skills nested symlink" \
  || nok "no spurious skills/skills nested symlink"
[ ! -e "$T4/.copilot/agents/agents" ] \
  && ok "no spurious agents/agents nested symlink" \
  || nok "no spurious agents/agents nested symlink"
rm -rf "$T4"

# ── Test 5: ~/.copilot/ directory has mode 700 ────────────────────────────────
echo ""
echo "=== 5. ~/.copilot/ has mode 700 ==="
COPILOT_PERMS=$(stat -f "%OLp" "$T1/.copilot" 2>/dev/null || stat -c "%a" "$T1/.copilot" 2>/dev/null)
[ "$COPILOT_PERMS" = "700" ] \
  && ok "~/.copilot/ has mode 700" \
  || nok "~/.copilot/ has mode 700 (got: $COPILOT_PERMS)"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
