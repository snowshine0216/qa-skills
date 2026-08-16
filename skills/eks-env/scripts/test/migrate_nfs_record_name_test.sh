#!/usr/bin/env bash
# Regression test: migrate-nfs.sh must address the leftover MstrEnvironmentRecord
# by its REAL name, not by the namespace.
#
# Measured on the live cluster 2026-07-31: `MstrEnvironmentRecord.metadata.name`
# equals the MstrEnvironment CR's name on all 78 namespaces holding both, and
# **57 of 89 records are NOT named after their namespace** (namespace
# `env-35qpq88y` holds record `test-env`, `env-3z781ckg` holds `source`, …).
#
# The old `kc delete mstrenvironmentrecord "$NS"` therefore no-opped on those
# envs, and — worse — the guard right after it (`kc get mstrenvironmentrecord
# "$NS" && die`) ALSO looked up the wrong name, so it saw "not found", read that
# as "cleared", and let the run continue. The operator got a deleted environment
# plus an `apply` rejected with "Environment record already exists, clean it
# first" and no clue why the cleanup that just claimed success did nothing.
#
# This is the same class of bug as the CR-name one fixed in resolve-ns.sh, on a
# second resource nobody had checked.
#
# Runs the REAL destructive path (--yes) against a stateful kubectl
# stub that logs every invocation, then asserts on the logged argv.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-nfs.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

ALIAS="pq2sm"
NS="env-h3j8i7mvvjo85j7g"
CR="mci-pq2sm-dev"            # deliberately NOT the namespace — the whole point
TO_SC="nfs-client-provisioner-storage-class-105"

TMP=$(mktemp -d)
EKS_DIR="$TMP/eks"
mkdir -p "$EKS_DIR"
: > "$EKS_DIR/$NS.kubeconfig"
KLOG="$TMP/kubectl.log"
STATE="$TMP/state"
mkdir -p "$STATE"

STUB="$TMP/bin"
mkdir -p "$STUB"
cat > "$STUB/kubectl" <<EOF
#!/usr/bin/env bash
# Log every invocation verbatim, one per line, for argv assertions.
printf '%s\n' "\$*" >> "$KLOG"
case "\$*" in
  # The CR resolves to a name that is NOT the namespace.
  *"get mstrenvironment "*"jsonpath={.items[*].metadata.name}"*)
    echo "$CR"; exit 0 ;;
  *"delete mstrenvironment "*)
    touch "$STATE/cr-deleted"; exit 0 ;;
  *"get mstrenvironment "*"environmentStatus"*)
    [[ -e "$STATE/recreated" ]] && echo RUNNING
    exit 0 ;;
  *"get mstrenvironment "*"controllerState"*) echo RUNNING; exit 0 ;;
  *"get mstrenvironment "*"--ignore-not-found"*"-o name"*)
    [[ -e "$STATE/cr-deleted" && ! -e "$STATE/recreated" ]] || echo "mstrenvironment.cloud.microstrategy.com/$CR"
    exit 0 ;;
  # After the delete, the CR is gone: this is what breaks the wait loop.
  *"get mstrenvironment "*)
    [[ -e "$STATE/cr-deleted" && ! -e "$STATE/recreated" ]] && exit 1
    cat <<'JSON'
{"apiVersion":"cloud.microstrategy.com/v1","kind":"MstrEnvironment",
 "metadata":{"name":"$CR","namespace":"$NS"},
 "spec":{"microstrategyVersion":"26.07","dnsEntry":"mci-pq2sm-dev.example",
   "persistentVolumeClaimSpecOverrides":{"storageClassName":"nfs-client-provisioner-storage-class",
     "resources":{"requests":{"storage":100}}}},
 "status":{"environmentStatus":"RUNNING"}}
JSON
    exit 0 ;;
  # The record exists under the CR's name only. A lookup by namespace MUST miss,
  # exactly as it does on the 57 live envs where the two differ.
  *"get mstrenvironmentrecord $CR"*"--ignore-not-found"*"-o name"*)
    [[ -e "$STATE/record-deleted" ]] || echo "mstrenvironmentrecord.cloud.microstrategy.com/$CR"
    exit 0 ;;
  *"get mstrenvironmentrecord $CR"*)
    [[ -e "$STATE/record-deleted" ]] && exit 1
    echo "$CR"; exit 0 ;;
  *"get mstrenvironmentrecord"*)
    exit 1 ;;
  *"delete mstrenvironmentrecord $CR"*)
    touch "$STATE/record-deleted"; exit 0 ;;
  *"delete mstrenvironmentrecord"*)
    exit 1 ;;
  *"get pvc -o name"*)
    echo "persistentvolumeclaim/mstr-env-test-persistent-storage"; exit 0 ;;
  *"delete pvc "*) touch "$STATE/pvc-deleted"; exit 0 ;;
  *"get pvc"*"--ignore-not-found"*"-o name"*)
    if [[ -e "$STATE/recreated" ]]; then
      echo "persistentvolumeclaim/mstr-env-test-persistent-storage"
    elif [[ ! -e "$STATE/pvc-deleted" ]]; then
      echo "persistentvolumeclaim/mstr-env-test-persistent-storage"
    fi
    exit 0 ;;
  *"get pvc"*"storageClassName"*)
    [[ -e "$STATE/recreated" ]] && echo "$TO_SC" || echo "nfs-client-provisioner-storage-class"
    exit 0 ;;
  *"get pvc"*"volumeName"*)        echo "pvc-testvol-0001"; exit 0 ;;
  *"get svc"*"ingressgateway"*)    echo "10.16.34.25"; exit 0 ;;
  *"get pods -o name"*)
    echo "pod/mstr-env-test-iserver-0"
    echo "pod/mstr-env-test-library-1"
    echo "pod/mstr-env-test-biweb-1"
    echo "pod/mstr-env-test-mobile-1"
    exit 0 ;;
  *"containers[0].name"*)          echo "ctr"; exit 0 ;;
  *"tar czf -"*"WEB-INF/xml mobile"*)
    d=\$(mktemp -d); mkdir -p "\$d/mobile"; printf '<root><cnfs/></root>\\n' > "\$d/mobile/mobileConfig.xml"; tar czf - -C "\$d" mobile; rm -rf "\$d"; exit 0 ;;
  *"tar czf -"*"plugins"*)
    d=\$(mktemp -d); mkdir -p "\$d/plugins/Sankey"; tar czf - -C "\$d" plugins; rm -rf "\$d"; exit 0 ;;
  *"find . -print0"*)             printf 'DIR .\nDIR ./Sankey\n'; exit 0 ;;
  *"ls -A"*"plugins"*)             echo "Sankey"; exit 0 ;;
  *"pgrep -x MSTRSvr"*)            echo "/opt/mstr/ContainerState/odbc.ini"; exit 0 ;;
  *"get secret"*)                  echo "apiVersion: v1"; exit 0 ;;
  *"apply -f "*)                   touch "$STATE/recreated"; exit 0 ;;
  *)                               exit 0 ;;
esac
EOF
chmod +x "$STUB/kubectl"

cat > "$STUB/aws" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *"head-object"*) echo "123456"; exit 0 ;;
  *"presign"*)     echo "https://example.invalid/presigned"; exit 0 ;;
  *)               exit 0 ;;
esac
EOF
chmod +x "$STUB/aws"
cat > "$STUB/curl" <<'EOF'
#!/usr/bin/env bash
echo "206"
EOF
chmod +x "$STUB/curl"

run_out=$(MIGRATE_CAPTURE_TIMEOUT_SECONDS=5 MIGRATE_LIFECYCLE_POLL_SECONDS=0 \
  WAIT_MAX=1 EKS_DIR="$EKS_DIR" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --yes 2>&1)
rc=$?

# Preflight against a vacuous pass: if the run never reached the record cleanup,
# every argv assertion below would trivially "pass" on an empty log.
if grep -q 'mstrenvironmentrecord' "$KLOG"; then
  note "PASS run reached the MstrEnvironmentRecord cleanup"
else
  note "FAIL run never reached the MstrEnvironmentRecord cleanup (rc=$rc)"
  echo "$run_out" | tail -20
fi

# 1. The delete addresses the record by its real name.
if grep -qE "delete mstrenvironmentrecord ${CR}( |$)" "$KLOG"; then
  note "PASS deletes mstrenvironmentrecord by its real name ($CR)"
else
  note "FAIL never issued 'delete mstrenvironmentrecord $CR'"
fi

# 2. It never addresses the record by the namespace.
if grep -qE "(get|delete) mstrenvironmentrecord ${NS}( |$)" "$KLOG"; then
  note "FAIL still addresses mstrenvironmentrecord by the namespace ($NS)"
else
  note "PASS never addresses mstrenvironmentrecord by the namespace"
fi

# 3. The post-cleanup guard checks the same real name — a guard that looks up the
#    wrong name reports "cleared" for a record that is still there.
if grep -qE "get mstrenvironmentrecord ${CR}( |$)" "$KLOG"; then
  note "PASS verifies the record is gone under its real name"
else
  note "FAIL post-cleanup verification does not look up $CR"
fi

# 4. The run completed: with the record genuinely cleared, nothing should die.
if [[ $rc -eq 0 ]]; then
  note "PASS destructive run exits 0 once the record is cleared"
else
  note "FAIL destructive run exited $rc"
  echo "$run_out" | tail -20
fi

rm -rf "$TMP"
echo
echo "summary: $pass passed, $fail failed"
exit $fail
