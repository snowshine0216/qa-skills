#!/usr/bin/env bash
# tests/setup.sh — Unit/integration tests for setup script logic
# Tests Node version detection and skill linking independently of live nvm/installs.
# Run: bash tests/setup.sh
set -uo pipefail

PASS=0
FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# ─────────────────────────────────────────────────────────────────────────────
# Cleanup — single EXIT trap collects all temp dirs
# ─────────────────────────────────────────────────────────────────────────────
CLEANUP_DIRS=()
cleanup() { rm -rf "${CLEANUP_DIRS[@]}"; }
trap cleanup EXIT

# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────

# Runs the version-detection logic from setup section 2 in isolation.
# Arguments:
#   $1 — fake "nvm ls --no-colors" output (multiline string)
#   $2 — NODE_FLOOR (integer)
#   $3 — NVMRC_VER (string, may be empty)
# Prints: "_HAS_COMPAT=<true|false>", "_COMPAT_VER=<value>", "TARGET_VER=<value>"
run_version_logic() {
  local fake_nvm_output="$1"
  local node_floor="$2"
  local nvmrc_ver="$3"

  bash <<SUBSHELL
NODE_FLOOR=$node_floor
NVMRC_VER='$nvmrc_ver'

_nvmrc_major="\${NVMRC_VER%%.*}"
if [ -n "\$_nvmrc_major" ] && echo "\$_nvmrc_major" | grep -qE '^[0-9]+\$' && [ "\$_nvmrc_major" -lt "\$NODE_FLOOR" ]; then
  TARGET_VER="\$NODE_FLOOR"
else
  TARGET_VER="\${NVMRC_VER:-\$NODE_FLOOR}"
fi

_HAS_COMPAT=false
_COMPAT_VER=""
while IFS= read -r _line; do
  for _v in \$(echo "\$_line" | grep -oE 'v[0-9]+\.[0-9]+\.[0-9]+' | sed 's/v//'); do
    _major="\${_v%%.*}"
    [ -z "\$_major" ] && continue
    echo "\$_major" | grep -qE '^[0-9]+\$' || continue
    if [ "\$_major" -ge "\$NODE_FLOOR" ]; then
      _HAS_COMPAT=true
      _COMPAT_VER="\$_v"
      break
    fi
  done
  [ "\$_HAS_COMPAT" = true ] && break
done <<'NVM_OUTPUT'
$fake_nvm_output
NVM_OUTPUT

echo "_HAS_COMPAT=\$_HAS_COMPAT"
echo "_COMPAT_VER=\$_COMPAT_VER"
echo "TARGET_VER=\$TARGET_VER"
SUBSHELL
}

# Runs the skill-linking logic from setup section 8 in isolation.
# Arguments:
#   $1 — SCRIPT_DIR (fake repo root with skills/ subdirectory)
#   $2 — HOME directory (temp dir to act as $HOME)
# Prints: the linking output
run_linking_logic() {
  local script_dir="$1"
  local fake_home="$2"

  bash <<SUBSHELL
SCRIPT_DIR='$script_dir'
HOME='$fake_home'
mkdir -p "\$HOME/.claude/skills"

_linked=0
_updated=0
_skipped=0

for _skill_dir in "\$SCRIPT_DIR"/skills/*/; do
  _skill_dir="\${_skill_dir%/}"
  _name=\$(basename "\$_skill_dir")
  [ -f "\$_skill_dir/SKILL.md" ] || continue
  _target="\$HOME/.claude/skills/\$_name"

  if [ -L "\$_target" ]; then
    ln -sfn "\$_skill_dir" "\$_target"
    echo "  updated: \$_name"
    _updated=\$(( _updated + 1 ))
  elif [ -d "\$_target" ]; then
    echo "  SKIP (real dir already exists at ~/.claude/skills/\$_name — remove it manually to link from this repo)"
    _skipped=\$(( _skipped + 1 ))
  else
    ln -sfn "\$_skill_dir" "\$_target"
    echo "  linked:  \$_name"
    _linked=\$(( _linked + 1 ))
  fi
done

echo "Skills: \$_linked linked, \$_updated updated, \$_skipped skipped (real dirs)"
SUBSHELL
}

# ─────────────────────────────────────────────────────────────────────────────
# Test 1: _HAS_COMPAT=true when nvm ls contains v24.x
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "=== 1. _HAS_COMPAT=true when nvm ls contains v24.x ==="
OUTPUT=$(run_version_logic "  v18.20.0
  v24.1.0
  v22.14.0" 22 "22")
echo "$OUTPUT" | grep -q "_HAS_COMPAT=true" \
  && ok "_HAS_COMPAT is true when v24.x present" \
  || nok "_HAS_COMPAT is true when v24.x present (output: $OUTPUT)"
echo "$OUTPUT" | grep -q "_COMPAT_VER=" \
  && ok "_COMPAT_VER is set when compatible version found" \
  || nok "_COMPAT_VER is set when compatible version found (output: $OUTPUT)"

# ─────────────────────────────────────────────────────────────────────────────
# Test 2: _HAS_COMPAT=false when only v18.x present
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "=== 2. _HAS_COMPAT=false when only v18.x present ==="
OUTPUT=$(run_version_logic "  v18.20.0
  v16.14.0" 22 "22")
echo "$OUTPUT" | grep -q "_HAS_COMPAT=false" \
  && ok "_HAS_COMPAT is false when only v18.x present" \
  || nok "_HAS_COMPAT is false when only v18.x present (output: $OUTPUT)"

# ─────────────────────────────────────────────────────────────────────────────
# Test 3: .nvmrc below floor — warn + use floor as TARGET_VER
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "=== 3. .nvmrc below floor: TARGET_VER becomes NODE_FLOOR, warn printed ==="

WARN_OUTPUT=$(bash <<'SUBSHELL'
NODE_FLOOR=22
NVMRC_VER="18"
_nvmrc_major="${NVMRC_VER%%.*}"
if [ -n "$_nvmrc_major" ] && echo "$_nvmrc_major" | grep -qE '^[0-9]+$' && [ "$_nvmrc_major" -lt "$NODE_FLOOR" ]; then
  echo "Warning: .nvmrc specifies Node $_nvmrc_major which is below the minimum floor $NODE_FLOOR. Using $NODE_FLOOR."
  TARGET_VER="$NODE_FLOOR"
else
  TARGET_VER="${NVMRC_VER:-$NODE_FLOOR}"
fi
echo "TARGET_VER=$TARGET_VER"
SUBSHELL
)

echo "$WARN_OUTPUT" | grep -q "Warning:" \
  && ok "Warning printed when .nvmrc below floor" \
  || nok "Warning printed when .nvmrc below floor (output: $WARN_OUTPUT)"
echo "$WARN_OUTPUT" | grep -q "TARGET_VER=22" \
  && ok "TARGET_VER set to floor (22) when .nvmrc specifies 18" \
  || nok "TARGET_VER set to floor (22) when .nvmrc specifies 18 (output: $WARN_OUTPUT)"

# ─────────────────────────────────────────────────────────────────────────────
# Test 4: Skill linking happy path — symlinks created for dirs with SKILL.md
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "=== 4. Skill linking: symlinks created for dirs with SKILL.md ==="
T4_REPO=$(mktemp -d); T4_HOME=$(mktemp -d)
CLEANUP_DIRS+=("$T4_REPO" "$T4_HOME")

# Create a fake skill with SKILL.md
mkdir -p "$T4_REPO/skills/my-skill"
echo "# My Skill" > "$T4_REPO/skills/my-skill/SKILL.md"

run_linking_logic "$T4_REPO" "$T4_HOME" > /dev/null 2>&1

[ -L "$T4_HOME/.claude/skills/my-skill" ] \
  && ok "symlink created for my-skill" \
  || nok "symlink created for my-skill"
[ "$(readlink "$T4_HOME/.claude/skills/my-skill")" = "$T4_REPO/skills/my-skill" ] \
  && ok "symlink points to correct target" \
  || nok "symlink points to correct target (got: $(readlink "$T4_HOME/.claude/skills/my-skill" 2>/dev/null))"

# ─────────────────────────────────────────────────────────────────────────────
# Test 5: Real dir collision → skip message contains "remove it manually"
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "=== 5. Skill linking: real dir collision → skip + warn ==="
T5_REPO=$(mktemp -d); T5_HOME=$(mktemp -d)
CLEANUP_DIRS+=("$T5_REPO" "$T5_HOME")

mkdir -p "$T5_REPO/skills/conflict-skill"
echo "# Conflict Skill" > "$T5_REPO/skills/conflict-skill/SKILL.md"

# Pre-create a real (non-symlink) dir at the target
mkdir -p "$T5_HOME/.claude/skills/conflict-skill"

LINK_OUTPUT=$(run_linking_logic "$T5_REPO" "$T5_HOME")

echo "$LINK_OUTPUT" | grep -q "remove it manually" \
  && ok "SKIP message includes 'remove it manually'" \
  || nok "SKIP message includes 'remove it manually' (output: $LINK_OUTPUT)"

# Target should still be a real dir (not replaced with symlink)
[ -d "$T5_HOME/.claude/skills/conflict-skill" ] && [ ! -L "$T5_HOME/.claude/skills/conflict-skill" ] \
  && ok "real dir preserved (not overwritten with symlink)" \
  || nok "real dir preserved (not overwritten with symlink)"

# Skipped count should be exactly 1
echo "$LINK_OUTPUT" | grep -q "1 skipped" \
  && ok "skipped count is 1" \
  || nok "skipped count is 1 (output: $LINK_OUTPUT)"

# ─────────────────────────────────────────────────────────────────────────────
# Test 6: Re-run → existing symlinks updated (no nesting)
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "=== 6. Skill linking: re-run updates existing symlinks, no nesting ==="
T6_REPO=$(mktemp -d); T6_HOME=$(mktemp -d)
CLEANUP_DIRS+=("$T6_REPO" "$T6_HOME")

mkdir -p "$T6_REPO/skills/stable-skill"
echo "# Stable Skill" > "$T6_REPO/skills/stable-skill/SKILL.md"

# First run
run_linking_logic "$T6_REPO" "$T6_HOME" > /dev/null 2>&1
[ -L "$T6_HOME/.claude/skills/stable-skill" ] \
  && ok "first run created symlink" \
  || nok "first run created symlink"

# Second run (idempotency)
RERUN_OUTPUT=$(run_linking_logic "$T6_REPO" "$T6_HOME")

echo "$RERUN_OUTPUT" | grep -q "updated: stable-skill" \
  && ok "second run reports 'updated'" \
  || nok "second run reports 'updated' (output: $RERUN_OUTPUT)"

# No nesting: symlink target should NOT be stable-skill/stable-skill
LINK_TARGET=$(readlink "$T6_HOME/.claude/skills/stable-skill")
[ "$LINK_TARGET" = "$T6_REPO/skills/stable-skill" ] \
  && ok "symlink still points to correct target after re-run (no nesting)" \
  || nok "symlink still points to correct target after re-run (got: $LINK_TARGET)"

# ─────────────────────────────────────────────────────────────────────────────
# Test 7: Dirs without SKILL.md → not linked
# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "=== 7. Skill linking: dirs without SKILL.md are not linked ==="
T7_REPO=$(mktemp -d); T7_HOME=$(mktemp -d)
CLEANUP_DIRS+=("$T7_REPO" "$T7_HOME")

# No-skill dir: has files but no SKILL.md
mkdir -p "$T7_REPO/skills/not-a-skill"
echo "# some content" > "$T7_REPO/skills/not-a-skill/README.md"

# Skill dir: has SKILL.md
mkdir -p "$T7_REPO/skills/real-skill"
echo "# Real Skill" > "$T7_REPO/skills/real-skill/SKILL.md"

run_linking_logic "$T7_REPO" "$T7_HOME" > /dev/null 2>&1

[ ! -e "$T7_HOME/.claude/skills/not-a-skill" ] \
  && ok "dir without SKILL.md not linked" \
  || nok "dir without SKILL.md not linked (entry exists at target)"
[ -L "$T7_HOME/.claude/skills/real-skill" ] \
  && ok "dir with SKILL.md is linked" \
  || nok "dir with SKILL.md is linked"

# ─────────────────────────────────────────────────────────────────────────────
echo ""
echo "Results: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] && exit 0 || exit 1
