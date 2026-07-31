#!/usr/bin/env bash
# Regression test: migrate-nfs.sh must capture the Web/Library visualization
# plugins during its state-capture phase, because the mstrbak restore does NOT
# repopulate them onto the new PVC (they live at
#   <REL>/library/webapps/library-wa-default/plugins  (library pod)
#   <REL>/web/webapps/web-wa-default/plugins           (biweb pod)
# bind-mounted to each pod's /usr/local/tomcat/webapps/0/plugins).
#
# Guards against the "restore drops plugins" gap: a fresh env on the new NFS
# would otherwise come up with only image-default plugins, silently losing every
# custom/community viz (Sankey, GanttChart, AutoNarratives, ...).
#
# Runs migrate-nfs.sh --dry-run with kubectl/aws/curl stubs so no real cluster
# is touched; the dry-run stops right after the capture + render + plan print,
# before any destructive action. Asserts both plugin tarballs were written and
# are valid gzip streams.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-nfs.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

ALIAS="pq2sm"                       # resolve-ns maps this to a known namespace
NS="env-h3j8i7mvvjo85j7g"           # pq2sm's namespace
TO_SC="nfs-client-provisioner-storage-class-105"

TMP=$(mktemp -d)
EKS_DIR="$TMP/eks"
mkdir -p "$EKS_DIR"
: > "$EKS_DIR/$NS.kubeconfig"       # existence check only

# ---- stub kubectl -----------------------------------------------------------
STUB="$TMP/bin"
mkdir -p "$STUB"
cat > "$STUB/kubectl" <<'EOF'
#!/usr/bin/env bash
case "$*" in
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
    exit 0 ;;
  *"containers[0].name"*)               echo "ctr"; exit 0 ;;
  *"tar czf -"*"plugins"*)
    # STUB_HANG_EXEC=plugins-tar simulates a wedged container exec / degraded API
    # server: the stream is established and then never produces anything. `exec`
    # so this pid IS the sleep (like kubectl, it dies on SIGTERM) — no shell
    # wrapper in between to swallow the signal.
    if [[ "${STUB_HANG_EXEC:-}" == "plugins-tar" ]]; then
      echo $$ >> "${STUB_HANG_PIDS:-/dev/null}"
      exec sleep 60
    fi
    printf 'PLUGINDATA' | gzip -c; exit 0 ;;
  *"ls -A"*"plugins"*)                  echo "Sankey"; exit 0 ;;
  *"exec"*"odbc.ini"*)                  echo "[ODBC]"; exit 0 ;;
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
run_out=$(EKS_DIR="$EKS_DIR" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --dry-run 2>&1)
rc=$?
[[ $rc -eq 0 ]] && note "PASS dry-run exits 0" || { note "FAIL dry-run rc=$rc"; echo "$run_out" | tail -20; }

LIB_TGZ="$OUT_DIR/plugins-capture/library-webapps0-plugins.tgz"
BIWEB_TGZ="$OUT_DIR/plugins-capture/biweb-webapps0-plugins.tgz"

# Test: library plugin tarball captured + valid gzip
if [[ -s "$LIB_TGZ" ]] && gzip -t "$LIB_TGZ" 2>/dev/null; then
  note "PASS library plugins captured to plugins-capture/ (valid gzip)"
else
  note "FAIL library plugins NOT captured ($LIB_TGZ)"
fi

# Test: biweb plugin tarball captured + valid gzip
if [[ -s "$BIWEB_TGZ" ]] && gzip -t "$BIWEB_TGZ" 2>/dev/null; then
  note "PASS biweb plugins captured to plugins-capture/ (valid gzip)"
else
  note "FAIL biweb plugins NOT captured ($BIWEB_TGZ)"
fi

# Test: post-restore checklist documents how to restore the plugins
if grep -q "plugins-capture" "$ENTRY" && grep -q "tar xzf" "$ENTRY"; then
  note "PASS script checklist references plugin restore (tar xzf from plugins-capture)"
else
  note "FAIL script checklist missing plugin restore instructions"
fi

# ---- bounded capture: a wedged exec must not hang the pre-flight phase -------
# The capture phase runs BEFORE the destructive delete+recreate, so a hung
# `kubectl exec` there is not data loss — it is an operator stuck at a prompt
# that never returns. Every state-capture exec must carry a wall-clock bound.
HANG_PIDS="$TMP/hang.pids"; : > "$HANG_PIDS"
HANG_EKS="$TMP/eks-hang"; mkdir -p "$HANG_EKS"; : > "$HANG_EKS/$NS.kubeconfig"
HANG_LOG="$TMP/hang-run.log"
BOUND=1          # MIGRATE_CAPTURE_TIMEOUT_SECONDS for this run
DEADLINE=8       # unbounded, the stub sleeps 60; bounded, both pods cost ~$BOUND each

hang_start=$(date +%s)
MIGRATE_CAPTURE_TIMEOUT_SECONDS="$BOUND" STUB_HANG_EXEC="plugins-tar" \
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

# Test: the wedged exec is terminated near the bound instead of hanging the run
if [[ "$hang_rc" == "0" && "$hang_elapsed" -lt "$DEADLINE" ]]; then
  note "PASS wedged plugin-capture exec bounded (run finished in ${hang_elapsed}s, < ${DEADLINE}s deadline)"
else
  note "FAIL wedged plugin-capture exec NOT bounded (rc=$hang_rc elapsed=${hang_elapsed}s, stub sleeps 60)"
fi

# Test: timing out is best-effort — warn + skip the artifact, do not abort the run
if grep -q "could not capture library plugins" "$HANG_LOG" \
   && grep -q "MIGRATION PLAN" "$HANG_LOG" \
   && grep -q "stopping before any destructive action" "$HANG_LOG"; then
  note "PASS timed-out plugin capture warns, skips the artifact, and still reaches dry-run completion"
else
  note "FAIL timed-out plugin capture did not warn/skip and still reach dry-run completion"
fi

# Test: the bound leaks no watchdog. A per-call watchdog that is not reaped would
# leave one `sleep <bound>` behind per capture exec, alive for the whole bound.
LEAK_BOUND=424242
LEAK_EKS="$TMP/eks-leak"; mkdir -p "$LEAK_EKS"; : > "$LEAK_EKS/$NS.kubeconfig"
MIGRATE_CAPTURE_TIMEOUT_SECONDS="$LEAK_BOUND" EKS_DIR="$LEAK_EKS" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --dry-run >/dev/null 2>&1
leaked=$(ps -eo pid,command 2>/dev/null | grep -c "[s]leep $LEAK_BOUND")
if [[ "$leaked" -eq 0 ]]; then
  note "PASS no watchdog processes leaked by the capture bound"
else
  note "FAIL $leaked watchdog 'sleep $LEAK_BOUND' processes leaked after the run"
  ps -eo pid,command | grep "[s]leep $LEAK_BOUND" | while read -r lp _; do kill -KILL "$lp" 2>/dev/null; done
fi

rm -rf "$TMP"
echo
echo "summary: $pass passed, $fail failed"
exit $fail
