#!/usr/bin/env bats
# Tests for SPAWN_MANIFEST detection and branching logic
#
# These are unit-level tests of the grep/sed pattern matching logic used by orchestrator
# scripts to detect SPAWN_MANIFEST markers in phase output. Tests run against fixture
# strings rather than live scripts so they are fast, isolated, and deterministic.
#
# Scripts under test (detection patterns extracted for unit testing):
#   skills/rca-orchestrator/scripts/run.sh            — grep -q '^SPAWN_MANIFEST:'
#   skills/qa-summary/scripts/orchestrate.sh          — extract_spawn_manifest() / SPAWN_BRIDGE branch
#   skills/defects-analysis/scripts/orchestrate.sh    — glob *SPAWN_MANIFEST:* + sed extraction
#   skills/single-defects-analysis/scripts/orchestrate.sh — grep -q "SPAWN_MANIFEST:" + sed
#   skills/fix-script-failure/scripts/orchestrate.sh  — grep -q "^SPAWN_MANIFEST:"
#   skills/ready-defects/scripts/orchestrate.sh       — glob *SPAWN_MANIFEST:* + sed extraction

load helpers/test_helper

# ---------------------------------------------------------------------------
# Fixture helpers
# ---------------------------------------------------------------------------

# Produce output that contains a SPAWN_MANIFEST line (like a real phase script would)
make_manifest_output() {
  local path="${1:-/tmp/test-manifest.json}"
  printf 'Phase output line 1\nSPAWN_MANIFEST: %s\nPhase output line 3\n' "$path"
}

# Produce output that has NO SPAWN_MANIFEST line
make_plain_output() {
  printf 'Phase output line 1\nPhase output line 2\nPhase complete\n'
}

# Extract the manifest path using the qa-summary / ready-defects sed pattern
extract_manifest_path() {
  # mirrors: sed -n 's/^SPAWN_MANIFEST:[[:space:]]*//p' | head -n1
  printf '%s' "$1" | sed -n 's/^SPAWN_MANIFEST:[[:space:]]*//p' | head -n1
}

# ---------------------------------------------------------------------------
# 1. rca-orchestrator/run.sh pattern: grep -q '^SPAWN_MANIFEST:'
# ---------------------------------------------------------------------------

@test "rca-orchestrator pattern: detects SPAWN_MANIFEST line at start of line" {
  local output
  output="$(make_manifest_output '/tmp/manifest.json')"
  printf '%s\n' "$output" | grep -q '^SPAWN_MANIFEST:'
}

@test "rca-orchestrator pattern: does not false-positive on plain output" {
  local output
  output="$(make_plain_output)"
  ! printf '%s\n' "$output" | grep -q '^SPAWN_MANIFEST:'
}

@test "rca-orchestrator pattern: does not match SPAWN_MANIFEST in the middle of a line" {
  # A line like "prefix SPAWN_MANIFEST: /path" should NOT match '^SPAWN_MANIFEST:'
  local output="some prefix SPAWN_MANIFEST: /tmp/x.json"
  ! printf '%s\n' "$output" | grep -q '^SPAWN_MANIFEST:'
}

@test "rca-orchestrator pattern: matches with no trailing space after colon" {
  # Minimal form: SPAWN_MANIFEST:/path
  printf 'SPAWN_MANIFEST:/tmp/manifest.json\n' | grep -q '^SPAWN_MANIFEST:'
}

# ---------------------------------------------------------------------------
# 2. qa-summary / ready-defects glob pattern: [[ "$output" == *"SPAWN_MANIFEST:"* ]]
# ---------------------------------------------------------------------------

@test "glob pattern: detects SPAWN_MANIFEST in multi-line output" {
  local output
  output="$(make_manifest_output '/tmp/manifest.json')"
  [[ "$output" == *"SPAWN_MANIFEST:"* ]]
}

@test "glob pattern: does not match plain output" {
  local output
  output="$(make_plain_output)"
  [[ "$output" != *"SPAWN_MANIFEST:"* ]]
}

@test "glob pattern: also matches SPAWN_MANIFEST mid-line (glob is broader than anchored grep)" {
  local output="note: SPAWN_MANIFEST: /tmp/x.json extra"
  [[ "$output" == *"SPAWN_MANIFEST:"* ]]
}

# ---------------------------------------------------------------------------
# 3. sed extraction pattern (qa-summary, ready-defects, defects-analysis)
#    sed -n 's/^SPAWN_MANIFEST:[[:space:]]*//p' | head -n1
# ---------------------------------------------------------------------------

@test "sed extraction: extracts path with single space after colon" {
  local output
  output="$(make_manifest_output '/tmp/my-manifest.json')"
  local extracted
  extracted="$(extract_manifest_path "$output")"
  [ "$extracted" = "/tmp/my-manifest.json" ]
}

@test "sed extraction: extracts path with multiple spaces after colon" {
  local output
  output="$(printf 'SPAWN_MANIFEST:   /var/tmp/test.json\n')"
  local extracted
  extracted="$(extract_manifest_path "$output")"
  [ "$extracted" = "/var/tmp/test.json" ]
}

@test "sed extraction: extracts path with no space after colon" {
  local output
  output="$(printf 'SPAWN_MANIFEST:/tmp/no-space.json\n')"
  local extracted
  extracted="$(extract_manifest_path "$output")"
  [ "$extracted" = "/tmp/no-space.json" ]
}

@test "sed extraction: returns empty string when no SPAWN_MANIFEST present" {
  local output
  output="$(make_plain_output)"
  local extracted
  extracted="$(extract_manifest_path "$output")"
  [ -z "$extracted" ]
}

@test "sed extraction: takes only first manifest line when multiple are present" {
  local output
  output="$(printf 'SPAWN_MANIFEST: /first.json\nSPAWN_MANIFEST: /second.json\n')"
  local extracted
  extracted="$(extract_manifest_path "$output")"
  [ "$extracted" = "/first.json" ]
}

@test "sed extraction: does not extract from mid-line SPAWN_MANIFEST (anchored ^)" {
  # A line with a prefix should NOT be extracted
  local output="note: SPAWN_MANIFEST: /tmp/x.json"
  local extracted
  extracted="$(extract_manifest_path "$output")"
  [ -z "$extracted" ]
}

# ---------------------------------------------------------------------------
# 4. SPAWN_BRIDGE=orchestrator branching logic
#    When SPAWN_BRIDGE=orchestrator the script echoes and exits 0 instead of
#    calling node spawn_from_manifest.mjs.  We test the conditional directly.
# ---------------------------------------------------------------------------

@test "SPAWN_BRIDGE=orchestrator branch: condition evaluates true when set to orchestrator" {
  local SPAWN_BRIDGE="orchestrator"
  [[ "${SPAWN_BRIDGE:-}" == "orchestrator" ]]
}

@test "SPAWN_BRIDGE branch: condition evaluates false when unset" {
  local SPAWN_BRIDGE=""
  ! [[ "${SPAWN_BRIDGE:-}" == "orchestrator" ]]
}

@test "SPAWN_BRIDGE branch: condition evaluates false for other values" {
  local SPAWN_BRIDGE="stub"
  ! [[ "${SPAWN_BRIDGE:-}" == "orchestrator" ]]
}

@test "SPAWN_BRIDGE branch: condition evaluates false for api value" {
  local SPAWN_BRIDGE="api"
  ! [[ "${SPAWN_BRIDGE:-}" == "orchestrator" ]]
}

# ---------------------------------------------------------------------------
# 5. defects-analysis specific: echo "$output" | grep -q "SPAWN_MANIFEST:"
#    (no line anchor — matches anywhere on the line)
# ---------------------------------------------------------------------------

@test "defects-analysis pattern: detects SPAWN_MANIFEST at start of line" {
  local output
  output="$(make_manifest_output '/tmp/manifest.json')"
  echo "$output" | grep -q "SPAWN_MANIFEST:"
}

@test "defects-analysis pattern: detects SPAWN_MANIFEST in middle of line (no anchor)" {
  local output="info: SPAWN_MANIFEST: /tmp/x.json"
  echo "$output" | grep -q "SPAWN_MANIFEST:"
}

@test "defects-analysis pattern: does not match plain output" {
  local output
  output="$(make_plain_output)"
  ! echo "$output" | grep -q "SPAWN_MANIFEST:"
}

# ---------------------------------------------------------------------------
# 6. single-defects-analysis: phase-specific checks (phase 2 vs phase 4/5)
#    The script only acts on SPAWN_MANIFEST when $PHASE == "2" or PHASE is 4/5.
#    We test the conditional logic in isolation.
# ---------------------------------------------------------------------------

@test "single-defects phase gate: manifest in phase 2 triggers action" {
  local PHASE="2"
  local output
  output="$(make_manifest_output '/tmp/manifest.json')"
  [[ "$PHASE" == "2" ]] && echo "$output" | grep -q "SPAWN_MANIFEST:"
}

@test "single-defects phase gate: manifest in phase 4 triggers action" {
  local PHASE="4"
  local output
  output="$(make_manifest_output '/tmp/manifest.json')"
  echo "$output" | grep -q "SPAWN_MANIFEST:" && [[ "$PHASE" == "4" || "$PHASE" == "5" ]]
}

@test "single-defects phase gate: manifest in phase 5 triggers action" {
  local PHASE="5"
  local output
  output="$(make_manifest_output '/tmp/manifest.json')"
  echo "$output" | grep -q "SPAWN_MANIFEST:" && [[ "$PHASE" == "4" || "$PHASE" == "5" ]]
}

@test "single-defects phase gate: manifest in phase 1 does NOT trigger phase-2 branch" {
  local PHASE="1"
  # The phase-2 check [[ "$PHASE" == "2" ]] must be false
  ! [[ "$PHASE" == "2" ]]
}

@test "single-defects phase gate: manifest in phase 3 does NOT trigger phase-4/5 branch" {
  local PHASE="3"
  ! [[ "$PHASE" == "4" || "$PHASE" == "5" ]]
}

# ---------------------------------------------------------------------------
# 7. fix-script-failure pattern: grep -q "^SPAWN_MANIFEST:" (anchored)
# ---------------------------------------------------------------------------

@test "fix-script-failure pattern: detects SPAWN_MANIFEST at line start" {
  local output
  output="$(make_manifest_output '/tmp/manifest.json')"
  echo "$output" | grep -q "^SPAWN_MANIFEST:"
}

@test "fix-script-failure pattern: does not match mid-line occurrence" {
  local output="note: SPAWN_MANIFEST: /tmp/x.json"
  ! echo "$output" | grep -q "^SPAWN_MANIFEST:"
}

@test "fix-script-failure pattern: does not match plain output" {
  local output
  output="$(make_plain_output)"
  ! echo "$output" | grep -q "^SPAWN_MANIFEST:"
}

# ---------------------------------------------------------------------------
# 8. Manifest path validation (the check [[ -z "$manifest_path" || ! -f "$manifest_path" ]])
#    Tests the guard that skips spawn when the extracted path is empty or missing.
# ---------------------------------------------------------------------------

@test "manifest path guard: empty path is treated as no-manifest (skip spawn)" {
  local manifest_path=""
  [[ -z "$manifest_path" ]]
}

@test "manifest path guard: non-existent file path causes guard to skip spawn" {
  local manifest_path="/tmp/this-does-not-exist-$$-spawn-manifest.json"
  # Guard condition: skip when path empty OR file does not exist
  [[ -z "$manifest_path" || ! -f "$manifest_path" ]]
}

@test "manifest path guard: existing file passes the guard" {
  setup_test_dir "spawn_manifest_guard"
  local manifest_path="${TEST_DIR}/manifest.json"
  echo '{"tasks":[]}' > "$manifest_path"
  # Guard should NOT skip (file exists and path non-empty)
  ! [[ -z "$manifest_path" || ! -f "$manifest_path" ]]
  cleanup_test_dir
}

@test "manifest path guard: path with only whitespace is treated as empty after extraction" {
  # sed extraction of a line like "SPAWN_MANIFEST:   " (path is only spaces)
  local raw_line="SPAWN_MANIFEST:   "
  local extracted
  extracted="$(printf '%s\n' "$raw_line" | sed -n 's/^SPAWN_MANIFEST:[[:space:]]*//p' | head -n1)"
  # After stripping the prefix+spaces the extracted value is empty
  [ -z "$extracted" ]
}
