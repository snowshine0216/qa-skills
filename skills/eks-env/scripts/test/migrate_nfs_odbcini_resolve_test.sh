#!/usr/bin/env bash
# Regression test: migrate-nfs.sh must resolve the REAL odbc.ini path from the
# live MSTRSvr process's ODBCINI env var instead of assuming a fixed path.
#
# Found on lod74 (2026-07-08): the running iserver read
# ODBCINI=/opt/mstr/ContainerState/iServer/odbc.ini, not the
# /opt/mstr/ContainerState/odbc.ini this script used to hardcode. A migration
# captured from the wrong path would silently miss the real warehouse DSN.
#
# Runs migrate-nfs.sh --dry-run with a kubectl stub that answers the
# /proc/<pid>/environ lookup with a non-default ODBCINI path, then asserts:
#   1. the captured odbc.ini.current content came from THAT resolved path
#      (not a hardcoded one)
#   2. the resolved path itself is recorded alongside the capture
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-nfs.sh"
STATE_CAPTURE="$SCRIPTS/lib/nfs-state-capture.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

ALIAS="pq2sm"                       # resolve-ns maps this to a known namespace
NS="env-h3j8i7mvvjo85j7g"           # pq2sm's namespace
TO_SC="nfs-client-provisioner-storage-class-105"
REAL_ODBCINI="/opt/mstr/ContainerState/iServer/odbc.ini"   # non-default, per-pod path
DSN_MARKER="[tutorial_wh_from_real_odbcini_path]"

TMP=$(mktemp -d)
EKS_DIR="$TMP/eks"
mkdir -p "$EKS_DIR"
: > "$EKS_DIR/$NS.kubeconfig"       # existence check only

# Unit-level regression: an output directory is intentionally reused between
# migration attempts. A failed fresh probe must never leave the previous run's
# DSN or path looking current.
source "$STATE_CAPTURE"
UNIT_MODE=""
kc() {
  case "$*" in
    *"get pods -o name"*) [[ "$UNIT_MODE" != missing-pod ]] && echo "pod/mstr-env-test-iserver-0" ;;
    *"containers[0].name"*) echo "ctr" ;;
  esac
}
capture_exec() {
  [[ "$UNIT_MODE" == unresolved ]] && return 0
  if [[ "$*" == *"pgrep -x MSTRSvr"* ]]; then echo "$REAL_ODBCINI"; return 0; fi
  return 1
}
log() { :; }

for UNIT_MODE in missing-pod unresolved unreadable; do
  UNIT_OUT="$TMP/stale-$UNIT_MODE"
  mkdir -p "$UNIT_OUT"
  printf 'stale-dsn\n' > "$UNIT_OUT/odbc.ini.current"
  printf '/stale/path\n' > "$UNIT_OUT/odbc.ini.current.path"
  capture_odbc_state "$UNIT_OUT"
  if [[ ! -e "$UNIT_OUT/odbc.ini.current" && ! -e "$UNIT_OUT/odbc.ini.current.path" ]]; then
    note "PASS $UNIT_MODE capture removes stale ODBC artifacts"
  else
    note "FAIL $UNIT_MODE capture retained a stale ODBC artifact"
  fi
done

# ---- stub kubectl -----------------------------------------------------------
STUB="$TMP/bin"
mkdir -p "$STUB"
cat > "$STUB/kubectl" <<EOF
#!/usr/bin/env bash
case "\$*" in
  *"get mstrenvironment"*"controllerState"*) echo "RUNNING"; exit 0 ;;
  *"get mstrenvironment"*"environmentStatus"*) echo "RUNNING"; exit 0 ;;
  *"get mstrenvironment"*"-o jsonpath={.items[*].metadata.name}"*)
    echo "env-h3j8i7mvvjo85j7g"; exit 0 ;;
  *"get mstrenvironment"*"-o json"*)
    cat <<'JSON'
{"apiVersion":"cloud.microstrategy.com/v1","kind":"MstrEnvironment",
 "metadata":{"name":"env-h3j8i7mvvjo85j7g","namespace":"env-h3j8i7mvvjo85j7g"},
 "spec":{"microstrategyVersion":"26.07","dnsEntry":"mci-pq2sm-dev.example",
   "persistentVolumeClaimSpecOverrides":{"storageClassName":"nfs-client-provisioner-storage-class",
     "resources":{"requests":{"storage":100}}}},
 "status":{"environmentStatus":"RUNNING"}}
JSON
    exit 0 ;;
  *"get mstrenvironment"*"dnsEntry"*)   echo "mci-pq2sm-dev.example"; exit 0 ;;
  *"get pvc -o name"*)
    echo "persistentvolumeclaim/mstr-env-test-persistent-storage"
    echo "persistentvolumeclaim/mstr-env-test-worker-node-persistent-storage"
    exit 0 ;;
  *"get pvc"*"storageClassName"*)       echo "nfs-client-provisioner-storage-class"; exit 0 ;;
  *"get pvc"*"volumeName"*)             echo "pvc-testvol-0001"; exit 0 ;;
  *"get svc"*"ingressgateway"*)         echo "10.16.34.25"; exit 0 ;;
  *"get pods -o name"*)
    echo "pod/mstr-env-test-iserver-0"
    echo "pod/mstr-env-test-library-58b54cb6bc-smtm6"
    echo "pod/mstr-env-test-biweb-86b8c5dd47-5nm88"
    echo "pod/mstr-env-test-mobile-58b54cb6bc-mobile"
    exit 0 ;;
  *"containers[0].name"*)               echo "ctr"; exit 0 ;;
  *"tar czf -"*"WEB-INF/xml mobile"*)
    archive_dir=\$(mktemp -d)
    mkdir -p "\$archive_dir/mobile"
    printf '<root><cnfs/></root>\\n' > "\$archive_dir/mobile/mobileConfig.xml"
    tar czf - -C "\$archive_dir" mobile
    rm -rf "\$archive_dir"
    exit 0 ;;
  *"tar czf -"*"plugins"*)
    archive_dir=\$(mktemp -d)
    mkdir -p "\$archive_dir/plugins/Sankey"
    tar czf - -C "\$archive_dir" plugins
    rm -rf "\$archive_dir"
    exit 0 ;;
  *"ls -A"*"plugins"*)                  echo "Sankey"; exit 0 ;;
  *"pgrep -x MSTRSvr"*)
    # STUB_HANG_EXEC=odbc-probe simulates the ODBCINI probe wedging against a
    # degraded API server: the exec stream opens and then never returns. \`exec\`
    # so this pid IS the sleep (like kubectl, it dies on SIGTERM).
    if [[ "\${STUB_HANG_EXEC:-}" == "odbc-probe" ]]; then
      echo \$\$ >> "\${STUB_HANG_PIDS:-/dev/null}"
      exec sleep 60
    fi
    echo "$REAL_ODBCINI"; exit 0 ;;
  *"exec"*"cat $REAL_ODBCINI"*)         echo "$DSN_MARKER"; exit 0 ;;
  *"exec"*"configOverride.properties"*) echo "iserver.default.hostname=x"; exit 0 ;;
  *"get secret"*)                       echo "apiVersion: v1"; exit 0 ;;
  *"get mstrenvironmentrecord"*)        exit 1 ;;
  *)                                    exit 0 ;;
esac
EOF
chmod +x "$STUB/kubectl"

# ---- stub aws + curl --------------------------------------------------------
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

# ---- run the dry-run --------------------------------------------------------
OUT_DIR="$EKS_DIR/${NS}-nfs-migrate"
run_out=$(MIGRATE_CAPTURE_TIMEOUT_SECONDS=3 EKS_DIR="$EKS_DIR" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --dry-run 2>&1)
rc=$?
[[ $rc -eq 0 ]] && note "PASS dry-run exits 0" || { note "FAIL dry-run rc=$rc"; echo "$run_out" | tail -20; }

ODBC_CURRENT="$OUT_DIR/odbc.ini.current"
ODBC_CURRENT_PATH="$OUT_DIR/odbc.ini.current.path"

# Test: odbc.ini.current was captured from the RESOLVED path, not a hardcoded default
if [[ -f "$ODBC_CURRENT" ]] && grep -qF "$DSN_MARKER" "$ODBC_CURRENT"; then
  note "PASS odbc.ini.current captured from the resolved ODBCINI path"
else
  note "FAIL odbc.ini.current missing or did not come from the resolved path"
fi

# Test: the resolved path itself is recorded, and it is the non-default per-pod path
if [[ -f "$ODBC_CURRENT_PATH" ]] && grep -qF "$REAL_ODBCINI" "$ODBC_CURRENT_PATH"; then
  note "PASS resolved ODBCINI path recorded alongside the capture"
else
  note "FAIL resolved ODBCINI path not recorded ($ODBC_CURRENT_PATH)"
fi

# Test: script does not hardcode the old default path anywhere it still executes
if grep -qE 'cat /opt/mstr/ContainerState/odbc\.ini[^.]' "$ENTRY" "$STATE_CAPTURE"; then
  note "FAIL script still hardcodes the old default odbc.ini path in an executed command"
else
  note "PASS no hardcoded default odbc.ini path remains in an executed command"
fi

# Test: the SHIPPED tr/grep/cut parse pipeline (not a hand-copied stand-in) really
# extracts ODBCINI from a NUL-delimited blob shaped like /proc/<pid>/environ. The
# kubectl stub above short-circuits the whole "pgrep|tr|grep|cut" chain (it can't
# reach into a real container's /proc), so it never actually exercises this parsing
# logic — a broken grep/cut would still pass the tests above. Pull the exact line
# out of the script and eval it against a synthetic fixture instead of /proc.
RAW_LINE=$(grep -F 'cut -d= -f2-' "$STATE_CAPTURE" | head -1)
PIPE_CMD="${RAW_LINE#*; }"          # drop the "PID=$(pgrep ...); " prefix
PIPE_CMD="${PIPE_CMD%\'*}"          # drop the trailing "' \" line-continuation
PIPE_CMD="${PIPE_CMD%\\}"
ENVIRON_FIXTURE="$TMP/fake-environ"
printf 'PATH=/usr/bin\0ODBCINI=%s\0HOME=/root\0' "$REAL_ODBCINI" > "$ENVIRON_FIXTURE"
PIPE_CMD="${PIPE_CMD//\/proc\/\$PID\/environ/$ENVIRON_FIXTURE}"
EXTRACTED=$(eval "$PIPE_CMD" 2>/dev/null)
if [[ "$EXTRACTED" == "$REAL_ODBCINI" ]]; then
  note "PASS shipped tr/grep/cut pipeline extracts ODBCINI from a NUL-delimited environ fixture"
else
  note "FAIL shipped pipeline extracted '$EXTRACTED', expected '$REAL_ODBCINI'"
fi

# Test: same pipeline correctly yields empty when ODBCINI is absent (the case that
# must trigger the "could not resolve" WARN log, not a silent empty-string success).
printf 'PATH=/usr/bin\0HOME=/root\0' > "$ENVIRON_FIXTURE"
EXTRACTED_ABSENT=$(eval "$PIPE_CMD" 2>/dev/null)
if [[ -z "$EXTRACTED_ABSENT" ]]; then
  note "PASS pipeline yields empty (not a false path) when ODBCINI is absent from environ"
else
  note "FAIL pipeline yielded '$EXTRACTED_ABSENT' for an environ with no ODBCINI entry"
fi

# Test: resolution failure is logged, not silently swallowed (the P0 both reviewers flagged)
if grep -q "could not resolve ODBCINI" "$STATE_CAPTURE"; then
  note "PASS script logs a WARN when ODBCINI cannot be resolved"
else
  note "FAIL script has no WARN log for unresolved ODBCINI (silent failure)"
fi

# Test: a resolved-but-unreadable path does not leave a false-success .path marker
if grep -q 'rm -f "\$out_dir/odbc.ini.current"' "$STATE_CAPTURE" && grep -q "could not read it" "$STATE_CAPTURE"; then
  note "PASS a failed cat on the resolved path is logged and does not leave a false-success marker"
else
  note "FAIL a failed cat on the resolved path could still leave a misleading odbc.ini.current.path"
fi

# Test: a wedged ODBCINI probe is bounded, warns, skips the artifact, and the
# dry-run still completes. Resolution runs BEFORE anything destructive, so an
# unbounded exec there strands the operator rather than losing data — but it
# must still degrade to the existing "could not resolve" best-effort path.
HANG_PIDS="$TMP/hang.pids"; : > "$HANG_PIDS"
HANG_EKS="$TMP/eks-hang"; mkdir -p "$HANG_EKS"; : > "$HANG_EKS/$NS.kubeconfig"
HANG_OUT_DIR="$HANG_EKS/${NS}-nfs-migrate"
HANG_LOG="$TMP/hang-run.log"
BOUND=3          # Leave headroom for mandatory tar captures after the wedged probe.
DEADLINE=55      # includes all mandatory capture gates; unbounded stub sleeps 60

hang_start=$(date +%s)
MIGRATE_CAPTURE_TIMEOUT_SECONDS="$BOUND" STUB_HANG_EXEC="odbc-probe" \
  STUB_HANG_PIDS="$HANG_PIDS" EKS_DIR="$HANG_EKS" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --dry-run \
  > "$HANG_LOG" 2>&1 &
hang_pid=$!
while kill -0 "$hang_pid" 2>/dev/null && [[ $(( $(date +%s) - hang_start )) -lt "$DEADLINE" ]]; do
  sleep 1
done
if kill -0 "$hang_pid" 2>/dev/null; then
  kill -KILL "$hang_pid" 2>/dev/null
  hang_rc="hung"
else
  wait "$hang_pid"; hang_rc=$?
fi
hang_elapsed=$(( $(date +%s) - hang_start ))
while read -r p; do [[ -n "$p" ]] && kill -KILL "$p" 2>/dev/null; done < "$HANG_PIDS"

if [[ "$hang_rc" == "0" && "$hang_elapsed" -lt "$DEADLINE" ]]; then
  note "PASS wedged ODBCINI probe bounded (run finished in ${hang_elapsed}s, < ${DEADLINE}s deadline)"
else
  note "FAIL wedged ODBCINI probe NOT bounded (rc=$hang_rc elapsed=${hang_elapsed}s, stub sleeps 60)"
fi

if grep -q "could not resolve ODBCINI" "$HANG_LOG" \
   && [[ ! -e "$HANG_OUT_DIR/odbc.ini.current" ]] \
   && grep -q "stopping before any destructive action" "$HANG_LOG"; then
  note "PASS timed-out ODBCINI probe warns, skips odbc.ini, and still reaches dry-run completion"
else
  note "FAIL timed-out ODBCINI probe did not warn/skip and still reach dry-run completion"
fi

rm -rf "$TMP"
echo
echo "summary: $pass passed, $fail failed"
exit $fail
