#!/usr/bin/env bash
# Tests for backup-to-s3.sh alias resolution.
#
# The script resolves the alias, then exits at the "kubeconfig not found" check
# BEFORE any kubectl call. Pointing EKS_DIR at an empty temp dir lets us exercise
# alias resolution without a cluster:
#   - a valid alias reaches the kubeconfig check with the correct namespace
#   - an unknown alias exits non-zero via the shared resolver
# Regression guard: 54nav (a 22-alias-only entry) must resolve — it used to fail
# "Unknown alias" under the old private 11-alias map.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/backup-to-s3.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

# Empty EKS_DIR so the script stops at the kubeconfig-not-found check (no kubectl).
TMPDIR="$(mktemp -d)"
cleanup() { rm -rf "$TMPDIR"; }
trap cleanup EXIT

run() { EKS_DIR="$TMPDIR" bash "$ENTRY" "$@" 2>&1; }

# ---------- regression: 54nav resolves (22-alias map, absent from old 11-map) ----------
out="$(run 54nav)"; rc=$?
[[ $rc -ne 0 ]] && note "PASS 54nav exits non-zero at kubeconfig check" \
  || note "FAIL 54nav should exit non-zero (no kubeconfig)"
[[ "$out" == *"env-523sfnijw6d27c3c.kubeconfig"* ]] \
  && note "PASS 54nav resolves to env-523sfnijw6d27c3c" \
  || note "FAIL 54nav did not resolve to env-523sfnijw6d27c3c: got='$out'"
[[ "$out" != *"Unknown alias"* ]] \
  && note "PASS 54nav is not rejected as unknown" \
  || note "FAIL 54nav wrongly rejected as unknown: got='$out'"

# ---------- existing behavior preserved: o2fz9 (was in old map too) ----------
out="$(run o2fz9)"
[[ "$out" == *"env-bbgp86oxt9myb7h9.kubeconfig"* ]] \
  && note "PASS o2fz9 resolves to env-bbgp86oxt9myb7h9" \
  || note "FAIL o2fz9 did not resolve: got='$out'"

# ---------- full namespace passed through unchanged ----------
out="$(run env-92ux75gfn2esv6zl)"
[[ "$out" == *"env-92ux75gfn2esv6zl.kubeconfig"* ]] \
  && note "PASS full namespace passes through" \
  || note "FAIL full namespace not passed through: got='$out'"

# ---------- unknown alias exits non-zero and does not reach kubeconfig check ----------
out="$(run notarealalias)"; rc=$?
[[ $rc -ne 0 ]] && note "PASS unknown alias exits non-zero" \
  || note "FAIL unknown alias should exit non-zero"
[[ "$out" != *".kubeconfig"* ]] \
  && note "PASS unknown alias stops before kubeconfig check" \
  || note "FAIL unknown alias reached kubeconfig check: got='$out'"

# ---------- no args exits non-zero with usage ----------
out="$(EKS_DIR="$TMPDIR" bash "$ENTRY" 2>&1)"; rc=$?
[[ $rc -ne 0 ]] && note "PASS no-arg exits non-zero" || note "FAIL no-arg should exit non-zero"
[[ "$out" == *"Usage:"* ]] && note "PASS no-arg prints usage" || note "FAIL no-arg usage: got='$out'"

echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] && exit 0 || exit 1
