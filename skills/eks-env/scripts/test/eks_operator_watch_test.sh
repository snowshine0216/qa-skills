#!/usr/bin/env bash
# Unit tests for eks-operator-watch.sh
#
# Covers the two PURE, cluster-free units:
#   1. `classify` — log text on stdin -> HEALTHY|WEDGED_INFORMER_RACE|NO_BOOT_MARKER
#   2. `launchd-plist` — emits a valid LaunchAgent plist with the requested fields
# plus basic arg handling (--help, unknown subcommand).
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENTRY="$HERE/../eks-operator-watch.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

# classify helper: feeds $1 on stdin, asserts token ($2) and exit code ($3)
classify_case() {
  local label="$1" input="$2" want_token="$3" want_rc="$4"
  local got_token got_rc
  got_token="$(printf '%s\n' "$input" | bash "$ENTRY" classify 2>/dev/null)"
  got_rc=$?
  if [[ "$got_token" == "$want_token" && "$got_rc" -eq "$want_rc" ]]; then
    note "PASS classify: $label -> $got_token (rc=$got_rc)"
  else
    note "FAIL classify: $label -> got '$got_token' rc=$got_rc, want '$want_token' rc=$want_rc"
  fi
}

HEALTHY_LINE='01:24:20 INFO DynamicNamespaceConfiguration - Operator is fully started and all event sources are healthy, try to start watch Namespace'
GIVEUP_LINE='01:25:30 WARN DynamicNamespaceConfiguration - Informer not ready after 30 attempts (60s), giving up'
MANUAL_STOP='10:00:00 ERROR InformerWrapper - Informer startup error: informer manually stopped before starting'
ATTEMPT_FAIL='10:00:01 WARN DynamicNamespaceConfiguration - Dynamic namespace initialization attempt 30 of 30 failed'

# 1. plain healthy boot
classify_case "healthy boot" "$HEALTHY_LINE" "HEALTHY" 0

# 2. informer give-up
classify_case "informer give-up" "$GIVEUP_LINE" "WEDGED_INFORMER_RACE" 1

# 3. manual-stop variant
classify_case "informer manually stopped" "$MANUAL_STOP" "WEDGED_INFORMER_RACE" 1

# 4. attempt N of 30 failed variant
classify_case "init attempt failed" "$ATTEMPT_FAIL" "WEDGED_INFORMER_RACE" 1

# 5. wedged THEN recovered in same buffer (most-recent marker wins -> healthy)
classify_case "give-up then healthy (recovered)" \
  "$(printf '%s\n%s\n' "$GIVEUP_LINE" "$HEALTHY_LINE")" "HEALTHY" 0

# 6. healthy THEN re-wedged (most-recent marker wins -> wedged)
classify_case "healthy then give-up (re-wedged)" \
  "$(printf '%s\n%s\n' "$HEALTHY_LINE" "$GIVEUP_LINE")" "WEDGED_INFORMER_RACE" 1

# 7. no boot markers at all (logs rotated past boot)
classify_case "no boot marker" "12:00:00 INFO some unrelated line" "NO_BOOT_MARKER" 2

# --- launchd-plist ----------------------------------------------------------
PLIST="$(bash "$ENTRY" launchd-plist --interval 600 --script /tmp/x/eks-operator-watch.sh --log /tmp/x/watch.log --label com.test.watch 2>/dev/null)"

plist_has() {
  local label="$1" pattern="$2"
  if printf '%s' "$PLIST" | grep -qF "$pattern"; then
    note "PASS plist: $label"
  else
    note "FAIL plist: $label (missing: $pattern)"
  fi
}

plist_has "plist open tag"       "<plist"
plist_has "plist close tag"      "</plist>"
plist_has "label key"            "<string>com.test.watch</string>"
plist_has "StartInterval key"    "<key>StartInterval</key>"
plist_has "interval value"       "<integer>600</integer>"
plist_has "script path arg"      "<string>/tmp/x/eks-operator-watch.sh</string>"
plist_has "quiet flag"           "<string>--quiet</string>"
plist_has "notify flag"          "<string>--notify</string>"
plist_has "log stdout path"      "<string>/tmp/x/watch.log</string>"
plist_has "RunAtLoad"            "<key>RunAtLoad</key>"

# default interval is 3600 (1 hr) when --interval omitted
PLIST_DEF="$(bash "$ENTRY" launchd-plist --script /tmp/x/w.sh 2>/dev/null)"
if printf '%s' "$PLIST_DEF" | grep -qF "<integer>3600</integer>"; then
  note "PASS plist: default interval 3600"
else
  note "FAIL plist: default interval should be 3600"
fi

# --- arg handling -----------------------------------------------------------
if bash "$ENTRY" --help >/dev/null 2>&1; then
  note "PASS --help exits 0"
else
  note "FAIL --help should exit 0"
fi

if bash "$ENTRY" bogus-subcommand >/dev/null 2>&1; then
  note "FAIL unknown subcommand should error"
else
  note "PASS unknown subcommand errors out"
fi

echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] && exit 0 || exit 1
