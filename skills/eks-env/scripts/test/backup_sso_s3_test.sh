#!/usr/bin/env bash
# Tests for backup-sso-s3.sh.
#   - derive_s3_dest pure helper (sourced; no kubectl/aws needed)
#   - usage/arg-parsing guards
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/backup-sso-s3.sh"

pass=0
fail=0
note() {
  echo "$1"
  if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi
}

# Source for the pure helper (script returns early when sourced).
# shellcheck source=../backup-sso-s3.sh
source "$ENTRY"

# ---------- derive_s3_dest: no override uses bucket/env_name ----------
got=$(derive_s3_dest "mci-dev-mstrbak" "mci-pq2sm-dev" "mci-pq2sm-dev-iserver-0-2026-06-08.tar.gz" "")
exp="s3://mci-dev-mstrbak/mci-pq2sm-dev/mci-pq2sm-dev-iserver-0-2026-06-08.tar.gz"
[[ "$got" == "$exp" ]] && note "PASS no-override dest" || note "FAIL no-override dest: got='$got'"

# ---------- derive_s3_dest: override with trailing slash ----------
got=$(derive_s3_dest "ignored" "ignored" "obj.tar.gz" "s3://mci-dev-mstrbak/mci-pq2sm-dev/")
exp="s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz"
[[ "$got" == "$exp" ]] && note "PASS override-with-slash dest" || note "FAIL override-with-slash dest: got='$got'"

# ---------- derive_s3_dest: override without trailing slash ----------
got=$(derive_s3_dest "ignored" "ignored" "obj.tar.gz" "s3://b/p")
exp="s3://b/p/obj.tar.gz"
[[ "$got" == "$exp" ]] && note "PASS override-no-slash dest" || note "FAIL override-no-slash dest: got='$got'"

# ---------- derive_object_name: pod-named archive -> env_name convention ----------
got=$(derive_object_name "mci-pq2sm-dev" "mstr-env-0gcea-iserver-0-2026-06-08-03_48_45.945281.tar.gz")
exp="mci-pq2sm-dev-iserver-0-2026-06-08-03_48_45.945281.tar.gz"
[[ "$got" == "$exp" ]] && note "PASS object-name rename" || note "FAIL object-name rename: got='$got'"

# ---------- derive_object_name: no -iserver-0- pattern -> raw basename ----------
got=$(derive_object_name "mci-x-dev" "weird-name.tar.gz")
[[ "$got" == "weird-name.tar.gz" ]] && note "PASS object-name fallback (no pattern)" || note "FAIL object-name fallback: got='$got'"

# ---------- derive_object_name: empty env_name -> raw basename ----------
got=$(derive_object_name "" "mstr-env-0gcea-iserver-0-ts.tar.gz")
[[ "$got" == "mstr-env-0gcea-iserver-0-ts.tar.gz" ]] && note "PASS object-name fallback (empty env)" || note "FAIL object-name empty-env: got='$got'"

# ---------- usage: no args exits non-zero and prints usage ----------
out=$("$ENTRY" 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 ]] && note "PASS no-arg exits non-zero" || note "FAIL no-arg should exit non-zero"
[[ "$out" == *"backup-sso-s3.sh"* ]] && note "PASS no-arg prints usage" || note "FAIL no-arg usage: got='$out'"

# ---------- usage: -h prints usage ----------
out=$("$ENTRY" -h 2>&1) && rc=0 || rc=$?
[[ "$out" == *"aws sso login"* ]] && note "PASS -h prints usage body" || note "FAIL -h usage body: got='$out'"

echo
echo "PASS=$pass FAIL=$fail"
[[ "$fail" -eq 0 ]]
