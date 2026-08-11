#!/usr/bin/env bash

run_nfs_migration() {
  acquire_migration_lock
  capture_and_render_migration
  if [[ "$DRY_RUN" -eq 1 ]]; then
    log "--dry-run: stopping before any destructive action."
    return 0
  fi
  retain_old_pv
  confirm_migration
  verify_source_unchanged_before_delete
  delete_old_environment
  recreate_environment
  restore_and_report
}

capture_and_render_migration() {
  log "Capturing current CR + configuration into $OUT_DIR"
  capture_migration_state "$OUT_DIR" "$CR_NAME"
  log "release=$RELEASE pvc=$PVC_CLAIM pv=$PV currentSC=$CUR_SC dns=$DNS lbIP=${LB_IP:-?}"
  [[ "$CUR_SC" != "$TO_SC" ]] || die "Already on storage class $TO_SC — nothing to migrate."
  [[ "$NO_WAIT" -eq 0 ]] || die "--no-wait cannot be used when migration captures state that must be restored and verified after RUNNING"
  obtain_backup
  render_recreate_manifest
  print_migration_plan
}

obtain_backup() {
  if [[ "$DO_BACKUP" -eq 1 ]]; then
    BK_LOG="$OUT_DIR/backup-sso.log"
    BACKUP_S3_BUCKET="$BACKUP_S3_BUCKET" bash "$SCRIPT_DIR/backup-sso-s3.sh" "$NS" 2>&1 | tee "$BK_LOG"
    BACKUP_S3_URL=$(sed -n 's/.*DONE -> \(s3:\/\/[^ ]*\).*/\1/p' "$BK_LOG" | tail -1)
    [[ -n "$BACKUP_S3_URL" ]] || die "Could not determine backup S3 URL from eks-backup-sso output"
  fi
  log "Backup object: $BACKUP_S3_URL"
  S3_BKT="${BACKUP_S3_URL#s3://}"
  S3_KEY="${S3_BKT#*/}"
  S3_BKT="${S3_BKT%%/*}"
  REMOTE_SIZE=$(aws s3api head-object --bucket "$S3_BKT" --key "$S3_KEY" --query ContentLength --output text 2>/dev/null) || die "Backup object not found in S3: $BACKUP_S3_URL"
  log "Backup verified in S3: $REMOTE_SIZE bytes"
  PRESIGN=$(aws s3 presign "$BACKUP_S3_URL" --expires-in 604800 2>/dev/null) || die "presign failed"
  CODE=$(curl -s -o /dev/null -w '%{http_code}' --range 0-1 "$PRESIGN" 2>/dev/null)
  [[ "$CODE" == 206 || "$CODE" == 200 ]] || die "Presigned URL not fetchable (HTTP $CODE)"
  log "Presigned restore URL validated (HTTP $CODE)"
}

render_recreate_manifest() {
  RECREATE_JSON="$OUT_DIR/recreate.${TO_SC}.json"
  python3 "$RENDER_PY" --storage-class "$TO_SC" --restore-url "$PRESIGN" < "$OUT_DIR/cr.current.json" > "$RECREATE_JSON" || die "manifest render failed"
  capture_required_secret_names "$OUT_DIR" "$RECREATE_JSON" "${CAPTURED_SECRETS[@]}"
  log "Rendered recreate manifest -> $RECREATE_JSON"
}

print_migration_plan() {
  cat <<PLAN

============================== MIGRATION PLAN ==============================
  env           : $NS  (release $RELEASE)
  DNS           : $DNS  (LB IP $LB_IP — MetalLB will re-pick lowest-free; verify after)
  storage class : $CUR_SC  ->  $TO_SC
  old PV        : $PV  (will be set Retain, then Released; data preserved)
  restore from  : $BACKUP_S3_URL  ($REMOTE_SIZE bytes)
  manifest      : $RECREATE_JSON
  artifacts     : $OUT_DIR
  DOWNTIME      : env is deleted then recreated; $NS_INPUT is OFFLINE during restore
===========================================================================
PLAN
}

retain_old_pv() {
  [[ -n "$PV" ]] || die "Could not resolve the old PV; refusing to delete the environment without a retained rollback source"
  admin_kc get pv "$PV" >/dev/null 2>&1 \
    || die "Could not read old PV $PV through cluster-admin context $ADMIN_CONTEXT"
  admin_kc patch pv "$PV" -p '{"spec":{"persistentVolumeReclaimPolicy":"Retain"}}' >/dev/null \
    || die "Could not set old PV $PV to Retain; refusing to delete the environment"
  log "Old PV $PV set to Retain (data preserved on delete)"
}

confirm_migration() {
  [[ "$ASSUME_YES" -eq 1 ]] && return 0
  printf '\nType the env alias/namespace (%s) to DELETE and recreate it: ' "$NS_INPUT"
  read -r CONFIRM
  [[ "$CONFIRM" == "$NS_INPUT" || "$CONFIRM" == "$NS" ]] || die "Confirmation mismatch; aborted."
}

delete_old_environment() {
  log "Deleting MstrEnvironment $NS ..."
  kc delete mstrenvironment "$CR_NAME" --wait=false >/dev/null 2>&1 \
    || die "Could not delete MstrEnvironment $CR_NAME"
  wait_for_resource_absent mstrenvironment "$CR_NAME" MstrEnvironment
  log "Deleting PVC $PVC_CLAIM (old PV stays Released/Retain) ..."
  kc delete pvc "$PVC_CLAIM" --wait=true --timeout=120s >/dev/null 2>&1 \
    || die "Could not delete PVC $PVC_CLAIM"
  wait_for_resource_absent pvc "$PVC_CLAIM" PVC
  clear_environment_record
}

wait_for_resource_absent() { # $1=kind $2=name $3=display label
  local kind="$1" name="$2" label="$3" current i
  local max_attempts="${MIGRATE_DELETE_WAIT_MAX:-40}"
  local poll_seconds="${MIGRATE_LIFECYCLE_POLL_SECONDS:-10}"
  [[ "$max_attempts" =~ ^[1-9][0-9]*$ ]] || die "MIGRATE_DELETE_WAIT_MAX must be a positive integer"
  [[ "$poll_seconds" =~ ^[0-9]+$ ]] || die "MIGRATE_LIFECYCLE_POLL_SECONDS must be a non-negative integer"
  for ((i = 1; i <= max_attempts; i++)); do
    current=$(kc get "$kind" "$name" --ignore-not-found -o name 2>/dev/null) \
      || die "Could not verify deletion of $label $name"
    [[ -z "$current" ]] && return 0
    sleep "$poll_seconds"
  done
  die "$label still exists after delete: $name"
}

clear_environment_record() {
  local current t
  current=$(kc get mstrenvironmentrecord "$CR_NAME" --ignore-not-found -o name 2>/dev/null) \
    || die "Could not query MstrEnvironmentRecord $CR_NAME"
  [[ -z "$current" ]] && return 0
  log "Clearing leftover MstrEnvironmentRecord $CR_NAME ..."
  for t in 1 2 3 4 5; do
    kc delete mstrenvironmentrecord "$CR_NAME" --wait=true --timeout=60s >/dev/null 2>&1 && break
    sleep 5
  done
  wait_for_resource_absent mstrenvironmentrecord "$CR_NAME" MstrEnvironmentRecord
}

recreate_environment() {
  log "Applying recreate manifest on $TO_SC ..."
  verify_required_secret_names "$OUT_DIR" "immediately before recreation"
  kc apply -f "$RECREATE_JSON" || die "apply failed (if 'record already exists', clear the MstrEnvironmentRecord and retry)"
  wait_for_replacement_pvc
  verify_recreated_retention "$OUT_DIR" "$CR_NAME"
}

wait_for_replacement_pvc() {
  local current i poll_seconds="${MIGRATE_LIFECYCLE_POLL_SECONDS:-30}"
  [[ "$WAIT_MAX" =~ ^[1-9][0-9]*$ ]] || die "WAIT_MAX must be a positive integer"
  [[ "$poll_seconds" =~ ^[0-9]+$ ]] || die "MIGRATE_LIFECYCLE_POLL_SECONDS must be a non-negative integer"
  for ((i = 1; i <= WAIT_MAX; i++)); do
    current=$(kc get pvc "$PVC_CLAIM" --ignore-not-found -o name 2>/dev/null) \
      || die "Could not query replacement PVC $PVC_CLAIM"
    if [[ -n "$current" ]]; then
      NEW_PVC_SC=$(kc get pvc "$PVC_CLAIM" -o jsonpath='{.spec.storageClassName}' 2>/dev/null) \
        || die "Could not read storage class from replacement PVC $PVC_CLAIM"
      [[ "$NEW_PVC_SC" == "$TO_SC" ]] \
        || die "Replacement PVC $PVC_CLAIM uses storage class ${NEW_PVC_SC:-<empty>}; expected storage class $TO_SC"
      log "New PVC storage class verified: $NEW_PVC_SC"
      return 0
    fi
    sleep "$poll_seconds"
  done
  die "Replacement PVC did not appear after recreation: $PVC_CLAIM"
}

restore_and_report() {
  log "Waiting for RUNNING (up to $((WAIT_MAX/2)) min)..."
  wait_for_running_states "$CR_NAME" "$WAIT_MAX" "after recreation"
  log "Environment controllerState/environmentStatus RUNNING/RUNNING"
  POST_RESTORE_STATUS=$(kc get mstrenvironment "$CR_NAME" -o jsonpath='{.status.environmentStatus}' 2>/dev/null)
  if post_restore_needs_running "$OUT_DIR"; then
    [[ "$POST_RESTORE_STATUS" == RUNNING ]] || die "Environment is not RUNNING after recreation; refusing to report retention complete before plugins/ODBC can be restored"
  fi
  restore_retained_state "$POST_RESTORE_STATUS" "$RELEASE" "$OUT_DIR" "$NS_INPUT" "$EKS_DIR" "$SCRIPT_DIR"
  if post_restore_needs_running "$OUT_DIR"; then
    log "Rechecking MstrEnvironment health after retained-state restoration..."
    wait_for_running_states "$CR_NAME" "$WAIT_MAX" "after retained-state restoration"
  fi
  NEW_LB_IP=$(kc get svc "${RELEASE}-istio-ingressgateway" -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null)
  print_post_restore_checklist
  log "migrate-nfs done for $NS"
}

print_post_restore_checklist() {
  local odbc_note="NOT CAPTURED this run (see WARN above) — find the DSN some other way (old backup, memory notes) before reapplying"
  [[ -s "$OUT_DIR/odbc.ini.current" ]] && odbc_note="see $OUT_DIR/odbc.ini.current for the DSN content to re-add"
  cat <<DONE

=========================== POST-RESTORE CHECKLIST ========================
 env status : $(kc get mstrenvironment "$CR_NAME" -o jsonpath='{.status.controllerState}/{.status.environmentStatus}' 2>/dev/null)
 new LB IP  : ${NEW_LB_IP:-?}  (was $LB_IP — if different, ask admin to re-point DNS $DNS)

 Reapply the env-specific bits that the backup does NOT restore:
  - MySQL ODBC driver + DSN (if used): copy the driver dir back into /opt/mstr/ContainerState/mysql, re-add the warehouse DSN to the new pod's REAL odbc.ini path (resolve via ODBCINI in /proc/<MSTRSvr-pid>/environ — do NOT assume it's the same path captured in $OUT_DIR/odbc.ini.current.path; $odbc_note), then: bash $SCRIPT_DIR/restore-mysql-odbc.sh $NS_INPUT
  - Library configOverride.properties and captured plugins were restored and byte/directory-verified after RUNNING. The canonical plugin source is $OUT_DIR/plugins-capture/persistent-plugins.tgz -> /data/plugins (Library/Web/Mobile); tier webapp captures are retained alongside it.
  - NodePorts: bash $SCRIPT_DIR/expose-nodeport.sh $NS_INPUT
  - SAP BW (if enabled): bash $SCRIPT_DIR/restore-sap-bw.sh $NS_INPUT

 VERIFY (login via $DNS, warehouse connectivity, USL health) BEFORE deleting the retained old PV:
   kubectl --kubeconfig $ADMIN_KUBECONFIG --context $ADMIN_CONTEXT delete pv $PV
==========================================================================
DONE
}
