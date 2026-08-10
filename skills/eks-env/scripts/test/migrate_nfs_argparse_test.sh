#!/usr/bin/env bash
# Arg-parsing guard tests for migrate-nfs.sh.
# Pure arg checks — every case exits during validation BEFORE any cluster I/O,
# so no kubectl/aws/kubeconfig is needed.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-nfs.sh"

pass=0
fail=0
note() {
  echo "$1"
  if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi
}

# 1) no args -> usage, non-zero
out=$("$ENTRY" 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 ]] && note "PASS no-arg exits non-zero" || note "FAIL no-arg should exit non-zero"
[[ "$out" == *"migrate-nfs.sh"* ]] && note "PASS no-arg prints usage" || note "FAIL no-arg usage: got='$out'"

# 2) -h -> usage body
out=$("$ENTRY" -h 2>&1) && rc=0 || rc=$?
[[ "$out" == *"storageClassName is IMMUTABLE"* ]] && note "PASS -h prints usage body" || note "FAIL -h usage body"

# 3) missing --to-sc
out=$("$ENTRY" pq2sm --backup 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 && "$out" == *"--to-sc"* ]] && note "PASS missing --to-sc errors" || note "FAIL missing --to-sc: rc=$rc got='$out'"

# 4) missing backup source
out=$("$ENTRY" pq2sm --to-sc nfs-client-provisioner-storage-class-103 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 && "$out" == *"backup source"* ]] && note "PASS missing backup source errors" || note "FAIL missing backup source: rc=$rc"

# 5) both backup sources
out=$("$ENTRY" pq2sm --to-sc sc-103 --backup --backup-s3 s3://b/k.tar.gz 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 && "$out" == *"not both"* ]] && note "PASS both-backup errors" || note "FAIL both-backup: rc=$rc"

# 6) unknown option
out=$("$ENTRY" pq2sm --to-sc sc-103 --bogus 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 && "$out" == *"unknown option"* ]] && note "PASS unknown option errors" || note "FAIL unknown option: rc=$rc"

# 7) unknown alias (valid flags) -> resolve_ns failure, non-zero, no cluster touch
out=$("$ENTRY" bogus-alias --to-sc sc-103 --backup 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 && "$out" == *"unknown namespace or alias"* ]] && note "PASS unknown alias errors" || note "FAIL unknown alias: rc=$rc got='$out'"

out=$(timeout 5 "$ENTRY" pq2sm --backup --to-sc 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 && $rc -ne 124 && "$out" == *"requires a value"* ]] && note "PASS dangling --to-sc fails without looping" || note "FAIL dangling --to-sc: rc=$rc got='$out'"

out=$(EKS_DIR=/nonexistent "$ENTRY" pq2sm --to-sc '../../unsafe' --backup 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 && "$out" == *"invalid storage class"* ]] && note "PASS unsafe storage-class name is rejected" || note "FAIL unsafe storage-class validation: rc=$rc got='$out'"

echo
echo "PASS=$pass FAIL=$fail"
[[ "$fail" -eq 0 ]]
