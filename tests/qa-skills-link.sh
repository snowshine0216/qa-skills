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

# Single parent temp dir for all tests — cleaned up via trap
TEST_TMPDIR=$(mktemp -d)
trap 'rm -rf "$TEST_TMPDIR"' EXIT

# Helper: run _link in an isolated subshell with TEST_HOME as HOME
# Usage: run_link_in <test_home>
# Passes paths as positional args to bash -c to avoid interpolation issues (#9)
run_link_in() {
  local test_home="$1"
  bash -c '
    export HOME="$1"
    _QA_SKILLS_TEST_SOURCE=1 source "$2"
    _link
  ' _ "$test_home" "$QA_SKILLS_BIN"
}

# ── Test 1: creates ~/.claude/skills symlinks ────────────────────────────────
echo ""
echo "=== 1. link creates ~/.claude/skills/ symlinks ==="
T1="$TEST_TMPDIR/t1"
mkdir -p "$T1"
run_link_in "$T1" > /dev/null 2>&1
SKILLS_DIR="$T1/.claude/skills"
[ -d "$SKILLS_DIR" ] \
  && ok "~/.claude/skills/ directory exists" \
  || nok "~/.claude/skills/ directory exists"
# Check at least one skill symlink was created
_skill_count=$(find "$SKILLS_DIR" -maxdepth 1 -type l 2>/dev/null | wc -l | tr -d ' ')
[ "$_skill_count" -gt 0 ] \
  && ok "~/.claude/skills/ contains $_skill_count skill symlinks" \
  || nok "~/.claude/skills/ contains skill symlinks (got: $_skill_count)"

# ── Test 2: creates ~/.claude/agents symlinks ────────────────────────────────
echo ""
echo "=== 2. link creates ~/.claude/agents/ symlinks ==="
AGENTS_DIR="$T1/.claude/agents"
[ -d "$AGENTS_DIR" ] \
  && ok "~/.claude/agents/ directory exists" \
  || nok "~/.claude/agents/ directory exists"
# Check at least one agent symlink was created
_agent_count=$(find "$AGENTS_DIR" -maxdepth 1 -type l 2>/dev/null | wc -l | tr -d ' ')
[ "$_agent_count" -gt 0 ] \
  && ok "~/.claude/agents/ contains $_agent_count agent symlinks" \
  || nok "~/.claude/agents/ contains agent symlinks (got: $_agent_count)"

# ── Test 3: creates ~/.claude/ directory if it doesn't exist ─────────────────
echo ""
echo "=== 3. creates ~/.claude/ when it doesn't exist ==="
T3="$TEST_TMPDIR/t3"
mkdir -p "$T3"
[ ! -d "$T3/.claude" ] \
  && ok "~/.claude/ does not exist before link" \
  || nok "~/.claude/ does not exist before link"
run_link_in "$T3" > /dev/null 2>&1
[ -d "$T3/.claude" ] \
  && ok "~/.claude/ created by link" \
  || nok "~/.claude/ created by link"

# ── Test 4: safe to re-run — -sfn does not create spurious nested symlinks ───
echo ""
echo "=== 4. safe to re-run — no spurious nested symlinks ==="
T4="$TEST_TMPDIR/t4"
mkdir -p "$T4"
run_link_in "$T4" > /dev/null 2>&1
_first_count=$(find "$T4/.claude/skills" -maxdepth 1 -type l 2>/dev/null | wc -l | tr -d ' ')
[ "$_first_count" -gt 0 ] && ok "first run created symlinks" || nok "first run created symlinks"
if run_link_in "$T4" > /dev/null 2>&1; then
  ok "second run (re-link) succeeds"
else
  nok "second run (re-link) succeeds"
fi
_second_count=$(find "$T4/.claude/skills" -maxdepth 1 -type l 2>/dev/null | wc -l | tr -d ' ')
[ "$_first_count" = "$_second_count" ] \
  && ok "symlink count unchanged after re-run ($_second_count)" \
  || nok "symlink count changed after re-run (first: $_first_count, second: $_second_count)"
# Check no nested symlinks inside skill dirs
_nested=$(find "$T4/.claude/skills" -mindepth 2 -name "skills" -type l 2>/dev/null | wc -l | tr -d ' ')
[ "$_nested" -eq 0 ] \
  && ok "no spurious nested skills symlinks" \
  || nok "no spurious nested skills symlinks"
_nested_agents=$(find "$T4/.claude/agents" -mindepth 2 -name "agents" -type l 2>/dev/null | wc -l | tr -d ' ')
[ "$_nested_agents" -eq 0 ] \
  && ok "no spurious nested agents symlinks" \
  || nok "no spurious nested agents symlinks"

# ── Test 5: skill symlinks point to correct source ──────────────────────────
echo ""
echo "=== 5. skill symlinks point to repo skills dir ==="
T5="$TEST_TMPDIR/t5"
mkdir -p "$T5"
run_link_in "$T5" > /dev/null 2>&1
_sample_link=$(find "$T5/.claude/skills" -maxdepth 1 -type l 2>/dev/null | head -1)
if [ -n "$_sample_link" ]; then
  _target=$(readlink "$_sample_link")
  case "$_target" in
    "$REPO_ROOT/skills/"*)
      ok "skill symlink points to repo/skills/ ($_target)" ;;
    *)
      nok "skill symlink points to repo/skills/ (got: $_target)" ;;
  esac
else
  nok "no skill symlinks found to verify"
fi

# ── Test 6: agent symlinks point to correct source ──────────────────────────
echo ""
echo "=== 6. agent symlinks point to repo .github/agents/ ==="
_sample_agent=$(find "$T5/.claude/agents" -maxdepth 1 -type l 2>/dev/null | head -1)
if [ -n "$_sample_agent" ]; then
  _target=$(readlink "$_sample_agent")
  case "$_target" in
    "$REPO_ROOT/.github/agents/"*)
      ok "agent symlink points to repo/.github/agents/ ($_target)" ;;
    *)
      nok "agent symlink points to repo/.github/agents/ (got: $_target)" ;;
  esac
else
  nok "no agent symlinks found to verify"
fi

# ── Test 7: no ~/.copilot/ created ──────────────────────────────────────────
echo ""
echo "=== 7. does NOT create ~/.copilot/ ==="
T7="$TEST_TMPDIR/t7"
mkdir -p "$T7"
run_link_in "$T7" > /dev/null 2>&1
[ ! -d "$T7/.copilot" ] \
  && ok "~/.copilot/ was NOT created" \
  || nok "~/.copilot/ was created (should not be)"

# ── Test: link installs the freshness hook for all three runtimes ───────────
echo ""
echo "=== link installs the qa-skills freshness hook (claude, codex, copilot) ==="
TH="$TEST_TMPDIR/thooks"
mkdir -p "$TH/.codex" "$TH/.copilot"
run_link_in "$TH" > /dev/null 2>&1
grep -q 'qa-skills-hook\\" claude SessionStart' "$TH/.claude/settings.json" 2>/dev/null \
  && ok "claude SessionStart hook installed" || nok "claude SessionStart hook installed"
grep -q 'qa-skills-hook\\" codex UserPromptSubmit' "$TH/.codex/hooks.json" 2>/dev/null \
  && ok "codex UserPromptSubmit hook installed" || nok "codex UserPromptSubmit hook installed"
grep -q 'qa-skills-hook\\" copilot sessionStart' "$TH/.copilot/hooks/qa-skills.json" 2>/dev/null \
  && ok "copilot sessionStart hook installed" || nok "copilot sessionStart hook installed"
run_link_in "$TH" > /dev/null 2>&1
_n=$(grep -o 'qa-skills-hook' "$TH/.claude/settings.json" | wc -l | tr -d ' ')
[ "$_n" = "2" ] && ok "re-link is idempotent (2 entries)" || nok "re-link is idempotent (got $_n)"

echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
