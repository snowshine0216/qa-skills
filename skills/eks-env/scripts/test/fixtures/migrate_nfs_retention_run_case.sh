run_case() { # $1=mode
  local mode="$1" timeout_seconds=240
  CASE="$ROOT/$mode"
  write_stubs "$CASE"
  KLOG="$CASE/kubectl.log"
  DNS_LOG="$CASE/dns.log"
  STATE="$CASE/state"
  MODE="$mode"
  export KLOG DNS_LOG STATE MODE CR NS TO_SC
  if [[ "$mode" == "concurrent-lock" ]]; then
    mkdir -p "$CASE/eks/$NS-nfs-migrate/.migration.lock"
    printf 'other-run\n' > "$CASE/eks/$NS-nfs-migrate/.migration.lock/pid"
  fi
  set +e
  timeout -k 2 "$timeout_seconds" env EKS_DIR="$CASE/eks" WAIT_MAX=1 \
    MIGRATE_CAPTURE_TIMEOUT_SECONDS=3 MIGRATE_STATUS_POLL_SECONDS=0 \
    MIGRATE_LIFECYCLE_POLL_SECONDS=0 MIGRATE_DELETE_WAIT_MAX=2 \
    PATH="$CASE/bin:$PATH" "$ENTRY" "$ALIAS" --to-sc "$TO_SC" \
    --backup-s3 "s3://mci-dev-mstrbak/mci-pq2sm-dev/obj.tar.gz" --yes \
    $([[ "$mode" == "no-wait" ]] && printf '%s' '--no-wait') \
    > "$CASE/output.log" 2>&1
  RC=$?
  set -e 2>/dev/null || true
  return 0
}
