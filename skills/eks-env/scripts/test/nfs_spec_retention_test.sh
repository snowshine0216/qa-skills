#!/usr/bin/env bash
# Unit coverage for immutable/runtime-managed fields in recreated CR verification.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
pass=0; fail=0
note() { echo "$1"; [[ "$1" == PASS* ]] && pass=$((pass + 1)) || fail=$((fail + 1)); }

source "$SCRIPTS/lib/nfs-spec-retention.sh"

cat > "$TMP/captured.json" <<'JSON'
{"spec":{"dnsEntry":"mci-example","internalRevision":17,"restoreFrom":{"s3":{"url":"old"}},"persistentVolumeClaimSpecOverrides":{"storageClassName":"old-sc","resources":{"requests":{"storage":"100Gi"}}}}}
JSON
cat > "$TMP/recreated.json" <<'JSON'
{"spec":{"dnsEntry":"mci-example","restoreFrom":{"s3":{"url":"new"}},"persistentVolumeClaimSpecOverrides":{"storageClassName":"new-sc","resources":{"requests":{"storage":"100Gi"}}}}}
JSON

if verify_recreated_spec "$TMP/captured.json" "$TMP/recreated.json"; then
  note "PASS verification ignores only migration/runtime-managed CR fields"
else
  note "FAIL migration/runtime-managed CR fields caused false spec drift"
fi

python3 - "$TMP/recreated.json" <<'PY'
import json, sys
path = sys.argv[1]
document = json.load(open(path))
document["spec"]["dnsEntry"] = "unexpected-drift"
json.dump(document, open(path, "w"))
PY
if verify_recreated_spec "$TMP/captured.json" "$TMP/recreated.json"; then
  note "FAIL real CR spec drift was accepted"
else
  note "PASS real CR spec drift fails closed"
fi

echo
echo "summary: $pass passed, $fail failed"
exit "$fail"
