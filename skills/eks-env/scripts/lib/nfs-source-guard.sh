#!/usr/bin/env bash
# Exclusive-run and final source-snapshot guards for destructive NFS migration.

acquire_migration_lock() {
  MIGRATION_LOCK_DIR="$OUT_DIR/.migration.lock"
  mkdir "$MIGRATION_LOCK_DIR" 2>/dev/null \
    || die "Another migration is active, or a stale lock exists: $MIGRATION_LOCK_DIR"
  trap release_migration_lock EXIT
  trap 'exit 130' HUP INT TERM
  printf '%s\n' "$$" > "$MIGRATION_LOCK_DIR/pid" \
    || die "Could not record migration lock ownership"
  MIGRATION_LEASE_NAME="qa-skills-nfs-migration"
  MIGRATION_LOCK_TOKEN="${NS}-$$-${RANDOM}-${RANDOM}"
  kc create -f - >/dev/null <<EOF \
    || die "Another host is migrating $NS, or the namespace migration Lease is stale"
apiVersion: coordination.k8s.io/v1
kind: Lease
metadata:
  name: $MIGRATION_LEASE_NAME
  namespace: $NS
spec:
  holderIdentity: "$MIGRATION_LOCK_TOKEN"
EOF
}

release_migration_lock() {
  local owner=""
  if [[ -n "${MIGRATION_LEASE_NAME:-}" && -n "${MIGRATION_LOCK_TOKEN:-}" ]]; then
    owner=$(kc get lease "$MIGRATION_LEASE_NAME" -o jsonpath='{.spec.holderIdentity}' 2>/dev/null) || true
    if [[ "$owner" == "$MIGRATION_LOCK_TOKEN" ]]; then
      kc delete lease "$MIGRATION_LEASE_NAME" --wait=true --timeout=30s >/dev/null 2>&1 \
        || log "WARN: could not release namespace migration Lease $MIGRATION_LEASE_NAME"
    fi
  fi
  [[ -n "${MIGRATION_LOCK_DIR:-}" ]] || return 0
  command rm -f "$MIGRATION_LOCK_DIR/pid" 2>/dev/null || true
  rmdir "$MIGRATION_LOCK_DIR" 2>/dev/null || true
}

read_source_odbc_path() { # $1=pod $2=container
  capture_exec "$1" -c "$2" -- sh -c '
    pid=$(pgrep -x MSTRSvr | head -1)
    test -n "$pid" && test -r "/proc/$pid/environ" || exit 21
    environment=$(tr "\0" "\n" < "/proc/$pid/environ") || exit 22
    printf "%s\n" "$environment" | awk -F= '\''$1 == "ODBCINI" { sub(/^[^=]*=/, ""); print; exit }'\''
  '
}

verify_source_odbc() { # $1=output dir
  local out_dir="$1" content="$1/odbc.ini.current" path_file="$1/odbc.ini.current.path"
  local has_content=0 has_path=0 pods pod cont current_path captured_path actual
  [[ -e "$content" ]] && has_content=1; [[ -e "$path_file" ]] && has_path=1
  [[ "$has_content" -eq "$has_path" ]] || die "Captured ODBC state is incomplete; restart the migration"
  pods=$(kc get pods -o name 2>/dev/null) || die "Could not list pods for final ODBC source check"
  pod=$(printf '%s\n' "$pods" | sed 's#pod/##' | grep -E -- '-iserver-0$' | head -1)
  if [[ -z "$pod" ]]; then
    [[ "$has_content" -eq 0 ]] || die "iServer disappeared after ODBC capture; restart the migration"
    return 0
  fi
  cont=$(container_for_pod "$pod") || die "Could not resolve iServer container during final ODBC source check"
  current_path=$(read_source_odbc_path "$pod" "$cont") || die "Could not resolve ODBCINI during final source check"
  if [[ "$has_content" -eq 0 ]]; then
    [[ -z "$current_path" ]] || die "ODBC state appeared after capture; restart the migration"
    return 0
  fi
  captured_path=$(command cat "$path_file") || die "Could not read captured ODBC path"
  [[ "$current_path" == "$captured_path" ]] || die "ODBCINI path changed after capture; restart the migration"
  actual=$(mktemp) || die "Could not create final ODBC verification file"
  capture_exec "$pod" -c "$cont" -- cat "$current_path" > "$actual" \
    || { command rm -f "$actual"; die "Could not reread ODBC state immediately before deletion"; }
  cmp -s "$content" "$actual" || { command rm -f "$actual"; die "ODBC state changed after capture; restart the migration"; }
  command rm -f "$actual"
}

verify_source_cr_spec() { # $1=output dir $2=CR name
  local out_dir="$1" cr_name="$2" current
  current="$out_dir/cr.pre-delete.json"
  kc get mstrenvironment "$cr_name" -o json > "$current" \
    || die "Could not reread source CR immediately before deletion"
  python3 - "$out_dir/cr.current.json" "$current" <<'PY' \
    || die "Source CR spec changed after capture; restart the migration"
import json, sys
with open(sys.argv[1], encoding="utf-8") as first, open(sys.argv[2], encoding="utf-8") as second:
    if json.load(first).get("spec") != json.load(second).get("spec"):
        raise SystemExit(1)
PY
}

verify_source_storage_identity() {
  local claim storage_class volume
  claim=$(kc get pvc -o name 2>/dev/null | sed 's#persistentvolumeclaim/##' \
    | grep -E -- '-persistent-storage$' | grep -v -- '-worker-node-' | head -1) \
    || die "Could not reread source PVC immediately before deletion"
  [[ "$claim" == "$PVC_CLAIM" ]] || die "Source PVC changed after capture; restart the migration"
  storage_class=$(kc get pvc "$PVC_CLAIM" -o jsonpath='{.spec.storageClassName}') \
    || die "Could not reread source PVC storage class"
  volume=$(kc get pvc "$PVC_CLAIM" -o jsonpath='{.spec.volumeName}') \
    || die "Could not reread source PV binding"
  [[ "$storage_class/$volume" == "$CUR_SC/$PV" ]] \
    || die "Source PVC storage identity changed after capture; restart the migration"
}

verify_source_configs() { # $1=output dir
  local out_dir="$1" pod cont path tmp
  path=/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties
  pod=$(pod_for_tier "$RELEASE" library) || die "Library pod disappeared before deletion"
  cont=$(container_for_pod "$pod")
  cmp -s "$out_dir/configOverride.properties.current" \
    <(capture_exec "$pod" -c "$cont" -- cat "$path") \
    || die "Library configOverride.properties changed after capture; restart the migration"
  pod=$(pod_for_tier "$RELEASE" mobile) || die "Mobile pod disappeared before deletion"
  cont=$(container_for_pod "$pod"); tmp=$(mktemp -d) || die "Could not create source-config verification workspace"
  mkdir -p "$tmp/captured" "$tmp/current"
  tar xzf "$out_dir/mobile-config.current.tgz" -C "$tmp/captured" \
    || die "Could not unpack captured Mobile config for final source check"
  capture_exec "$pod" -c "$cont" -- tar czf - -C /usr/local/tomcat/webapps/0/WEB-INF/xml mobile > "$tmp/current.tgz" \
    || die "Could not reread Mobile config immediately before deletion"
  tar xzf "$tmp/current.tgz" -C "$tmp/current" \
    || die "Could not unpack current Mobile config for final source check"
  diff -r "$tmp/captured/mobile" "$tmp/current/mobile" >/dev/null \
    || die "Mobile config changed after capture; restart the migration"
  command rm -rf "$tmp"
}

verify_source_plugins() { # $1=output dir
  local out_dir="$1" label tier parent archive pod cont actual
  for label in canonical library biweb mobile; do
    tier="$label"; parent=/usr/local/tomcat/webapps/0
    archive="$out_dir/plugins-capture/${label}-webapps0-plugins.tgz"
    [[ "$label" == canonical ]] && { tier=library; parent=/data; archive="$out_dir/plugins-capture/persistent-plugins.tgz"; }
    pod=$(pod_for_tier "$RELEASE" "$tier") || die "$tier pod disappeared before deletion"
    cont=$(container_for_pod "$pod"); actual="$archive.manifest.pre-delete"
    plugin_manifest "$pod" "$cont" "$parent/plugins" "$actual"
    cmp -s "$archive.manifest" "$actual" \
      || die "$label plugins changed after capture; restart the migration"
  done
}

verify_source_unchanged_before_delete() {
  verify_source_cr_spec "$OUT_DIR" "$CR_NAME"
  verify_source_storage_identity
  verify_source_odbc "$OUT_DIR"
  verify_source_configs "$OUT_DIR"
  verify_source_plugins "$OUT_DIR"
  verify_required_secret_names "$OUT_DIR" "immediately before deletion"
  log "Verified source CR, PVC, configs, plugins, and Secrets are unchanged before deletion"
}
