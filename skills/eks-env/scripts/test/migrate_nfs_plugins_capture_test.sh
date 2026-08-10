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
# Runs migrate-nfs.sh --dry-run with stubs so no real cluster is touched.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-nfs.sh"

pass=0; fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

ALIAS="pq2sm"                       # resolve-ns maps this to a known namespace
NS="env-h3j8i7mvvjo85j7g"           # pq2sm's namespace
TO_SC="nfs-client-provisioner-storage-class-105"
NORMAL_CAPTURE_TIMEOUT=3

TMP=$(mktemp -d)
EKS_DIR="$TMP/eks"
mkdir -p "$EKS_DIR"
: > "$EKS_DIR/$NS.kubeconfig"       # existence check only

STUB="$TMP/bin"
mkdir -p "$STUB"
FIXTURES="$HERE/fixtures"
ln -s "$FIXTURES/migrate_nfs_plugins_kubectl" "$STUB/kubectl"
ln -s "$FIXTURES/migrate_nfs_plugins_aws" "$STUB/aws"
ln -s "$FIXTURES/migrate_nfs_plugins_curl" "$STUB/curl"

# ---- run the dry-run --------------------------------------------------------
OUT_DIR="$EKS_DIR/${NS}-nfs-migrate"
run_out=$(MIGRATE_CAPTURE_TIMEOUT_SECONDS="$NORMAL_CAPTURE_TIMEOUT" EKS_DIR="$EKS_DIR" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --dry-run 2>&1)
rc=$?
[[ $rc -eq 0 ]] && note "PASS dry-run exits 0" || { note "FAIL dry-run rc=$rc"; echo "$run_out" | tail -20; }

LIB_TGZ="$OUT_DIR/plugins-capture/library-webapps0-plugins.tgz"
BIWEB_TGZ="$OUT_DIR/plugins-capture/biweb-webapps0-plugins.tgz"
CANONICAL_TGZ="$OUT_DIR/plugins-capture/persistent-plugins.tgz"
MOBILE_TGZ="$OUT_DIR/plugins-capture/mobile-webapps0-plugins.tgz"

# Test: library plugin tarball captured + valid gzip
if [[ -s "$LIB_TGZ" ]] && tar tzf "$LIB_TGZ" >/dev/null 2>&1; then
  note "PASS library plugins captured to plugins-capture/ (valid gzip)"
else
  note "FAIL library plugins NOT captured ($LIB_TGZ)"
fi

# Test: canonical PVC plugin store captured from the Library pod's /data mount.
if [[ -s "$CANONICAL_TGZ" ]] && tar tzf "$CANONICAL_TGZ" | grep -q '^plugins/'; then
  note "PASS canonical /data/plugins captured to plugins-capture/"
else
  note "FAIL canonical /data/plugins NOT captured ($CANONICAL_TGZ)"
fi

# Test: biweb plugin tarball captured + valid gzip
if [[ -s "$BIWEB_TGZ" ]] && tar tzf "$BIWEB_TGZ" >/dev/null 2>&1; then
  note "PASS biweb plugins captured to plugins-capture/ (valid gzip)"
else
  note "FAIL biweb plugins NOT captured ($BIWEB_TGZ)"
fi

# Test: Mobile is a mandatory tier, just like the separately mandatory Mobile
# configuration capture. Its plugin mount must not be silently skipped.
if [[ -s "$MOBILE_TGZ" ]] && tar tzf "$MOBILE_TGZ" >/dev/null 2>&1; then
  note "PASS mobile plugins captured to plugins-capture/ (valid gzip)"
else
  note "FAIL mobile plugins NOT captured ($MOBILE_TGZ)"
fi

# Test: manifests describe the complete tree rather than files only: empty
# directories and symlink targets are part of a plugin's observable state.
if grep -qx 'DIR ./Sankey/empty-child' "$LIB_TGZ.manifest" \
   && grep -qx 'LINK ./Sankey/current.js -> plugin.js' "$LIB_TGZ.manifest" \
   && grep -q '^FILE [0-9a-f]\{64\} ./Sankey/plugin.js$' "$LIB_TGZ.manifest"; then
  note "PASS plugin manifest preserves directories, symlinks, and files"
else
  note "FAIL plugin manifest omits a directory, symlink target, or file hash"
fi

# A source root can legitimately be empty. It still has to be captured so the
# restore phase can clear image-generated/stale target plugins exactly.
EMPTY_EKS="$TMP/eks-empty"; mkdir -p "$EMPTY_EKS"; : > "$EMPTY_EKS/$NS.kubeconfig"
EMPTY_OUT="$EMPTY_EKS/${NS}-nfs-migrate"
empty_out=$(MIGRATE_CAPTURE_TIMEOUT_SECONDS="$NORMAL_CAPTURE_TIMEOUT" STUB_EMPTY_PLUGINS=1 EKS_DIR="$EMPTY_EKS" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --dry-run 2>&1)
empty_rc=$?
EMPTY_MOBILE_TGZ="$EMPTY_OUT/plugins-capture/mobile-webapps0-plugins.tgz"
if [[ $empty_rc -eq 0 ]] && tar tzf "$EMPTY_MOBILE_TGZ" | grep -qx 'plugins/' \
   && grep -qx 'DIR \.' "$EMPTY_MOBILE_TGZ.manifest" \
   && [[ $(wc -l < "$EMPTY_MOBILE_TGZ.manifest" | tr -d ' ') -eq 1 ]]; then
  note "PASS empty Mobile plugin root is captured with an explicit exact manifest"
else
  note "FAIL empty plugin root was skipped or not represented exactly (rc=$empty_rc)"
  echo "$empty_out" | tail -20
fi

# Mobile configuration is mandatory, and the plugin tier must have the same
# fail-closed policy. Missing it must abort before the migration plan.
NO_MOBILE_EKS="$TMP/eks-no-mobile"; mkdir -p "$NO_MOBILE_EKS"; : > "$NO_MOBILE_EKS/$NS.kubeconfig"
NO_MOBILE_LOG="$TMP/no-mobile.log"
MIGRATE_CAPTURE_TIMEOUT_SECONDS="$NORMAL_CAPTURE_TIMEOUT" STUB_NO_MOBILE=1 EKS_DIR="$NO_MOBILE_EKS" PATH="$STUB:$PATH" \
  "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
  --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --dry-run \
  > "$NO_MOBILE_LOG" 2>&1
no_mobile_rc=$?
if [[ $no_mobile_rc -ne 0 ]] \
   && grep -q 'No Mobile pod found; cannot capture persisted Mobile configuration' "$NO_MOBILE_LOG" \
   && ! grep -q 'MIGRATION PLAN' "$NO_MOBILE_LOG"; then
  note "PASS missing Mobile tier aborts before the migration plan"
else
  note "FAIL missing Mobile tier did not fail closed before migration (rc=$no_mobile_rc)"
fi

# Test: post-restore checklist documents how to restore the plugins
if grep -q "nfs-plugin-retention.sh" "$ENTRY" && grep -q "tar xzf" "$SCRIPTS/lib/nfs-plugin-retention.sh"; then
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
BOUND=3          # Leave headroom for mandatory captures before the wedged plugin call.
DEADLINE=55      # Remains below the stub's unbounded 60-second sleep.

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

# Test: the wedged exec is terminated near the bound instead of hanging the run.
# A nonempty plugin directory makes capture mandatory, so failure is fail-closed
# before the migration reaches any destructive stage.
if [[ "$hang_rc" != "hung" && "$hang_elapsed" -lt "$DEADLINE" ]]; then
  note "PASS wedged plugin-capture exec bounded (run finished in ${hang_elapsed}s, < ${DEADLINE}s deadline)"
else
  note "FAIL wedged plugin-capture exec NOT bounded (rc=$hang_rc elapsed=${hang_elapsed}s, stub sleeps 60)"
fi

# Test: timing out fails closed — deleting the source would risk the only custom
# plugin copy, even though this particular invocation is a dry-run.
if grep -q "Could not capture canonical plugins" "$HANG_LOG" \
   && ! grep -q "MIGRATION PLAN" "$HANG_LOG"; then
  note "PASS timed-out plugin capture aborts before the migration plan/deletion"
else
  note "FAIL timed-out plugin capture did not fail closed before migration"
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
