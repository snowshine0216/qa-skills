#!/usr/bin/env bash
# Runtime configuration restoration performed only after the environment is RUNNING.

restore_exec() {
  local MIGRATE_CAPTURE_TIMEOUT_SECONDS="${MIGRATE_RESTORE_TIMEOUT_SECONDS:-120}"
  [[ "$MIGRATE_CAPTURE_TIMEOUT_SECONDS" =~ ^[1-9][0-9]*$ ]] \
    || die "MIGRATE_RESTORE_TIMEOUT_SECONDS must be a positive integer"
  capture_exec "$@"
}

atomic_remote_write() { # $1=pod $2=container $3=remote path $4=local source
  local pod="$1" cont="$2" path="$3" source="$4" digest
  digest=$(sha256sum "$source" | awk '{print $1}') \
    || return 1
  restore_exec -i "$pod" -c "$cont" -- sh -c '
    path=$1 expected=$2 dir=${1%/*} base=${1##*/}
    tmp="$dir/.${base}.nfs-migrate.$$"
    trap '\''rm -f "$tmp"'\'' 0 1 2 15
    if test -e "$path"; then cp -p "$path" "$tmp" || exit 1
    else umask 022; : > "$tmp" || exit 1; fi
    cat > "$tmp" || exit 1
    actual=$(sha256sum "$tmp" | cut -d" " -f1)
    test "$actual" = "$expected" || exit 41
    mv -f "$tmp" "$path"
  ' sh "$path" "$digest" < "$source"
}

restore_captured_odbc() { # $1=output dir $2=namespace input $3=eks dir $4=script dir
  local out_dir="$1" ns_input="$2" eks_dir="$3" script_dir="$4" pod cont new_odbcini
  [[ -s "$out_dir/odbc.ini.current" ]] || return 0
  pod=$(kc get pods -o name 2>/dev/null | sed 's#pod/##' | grep -E -- '-iserver-0$' | head -1)
  [[ -n "$pod" ]] || die "No iserver pod found after restore; cannot retain captured ODBC DSN"
  cont=$(container_for_pod "$pod")
  new_odbcini=$(kc exec "$pod" -c "$cont" -- sh -c 'PID=$(pgrep -x MSTRSvr | head -1); tr "\0" "\n" < /proc/$PID/environ | grep "^ODBCINI=" | cut -d= -f2-' 2>/dev/null) || die "Could not resolve ODBCINI from the restored MSTRSvr process"
  [[ -n "$new_odbcini" ]] || die "Restored MSTRSvr has no ODBCINI; cannot retain captured DSN"
  atomic_remote_write "$pod" "$cont" "$new_odbcini" "$out_dir/odbc.ini.current" \
    || die "Could not atomically write captured odbc.ini to restored pod $pod"
  cmp -s "$out_dir/odbc.ini.current" <(kc exec "$pod" -c "$cont" -- cat "$new_odbcini") || die "Restored odbc.ini byte verification failed for $new_odbcini"
  if kc exec "$pod" -c "$cont" -- test -f /opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so; then
    EKS_DIR="$eks_dir" bash "$script_dir/restore-mysql-odbc.sh" "$ns_input" || die "restore-mysql-odbc.sh failed after restoring the captured DSN"
  elif kc exec "$pod" -c "$cont" -- test ! -e /opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so; then
    log "No PVC-backed MySQL ODBC driver found; retained the DSN without patching odbcinst.ini"
  else
    die "Could not determine whether the PVC-backed MySQL ODBC driver exists"
  fi
  log "Restored and byte-verified captured ODBC DSN at $new_odbcini"
}

restore_library_config() { # $1=release $2=output dir
  local release="$1" out_dir="$2" pod cont path target merged target_hash
  [[ -e "$out_dir/configOverride.properties.current" ]] || return 0
  path=/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties
  pod=$(pod_for_tier "$release" library) || die "No running library pod found after restore; cannot retain Library config"
  cont=$(container_for_pod "$pod")
  target="$out_dir/configOverride.properties.recreated"
  merged="$out_dir/configOverride.properties.delta-merged"
  kc exec "$pod" -c "$cont" -- cat "$path" > "$target" || die "Could not read recreated Library configOverride.properties"
  python3 "$SCRIPT_DIR/lib/nfs-config-delta.py" properties "$out_dir/configOverride.properties.current" "$target" "$merged" || die "Could not delta-merge Library configOverride.properties"
  if ! cmp -s "$target" "$merged"; then
    target_hash=$(python3 -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1], "rb").read()).hexdigest())' "$target")
    restore_exec -i "$pod" -c "$cont" -- sh -c '
      path=$1 expected=$2 lock=${1}.nfs-migrate-lock tmp=${1}.nfs-migrate.$$
      mkdir "$lock" || exit 43
      trap '\''rm -f "$tmp"; rmdir "$lock"'\'' 0 1 2 15
      test "$(sha256sum "$path" | cut -d" " -f1)" = "$expected" || exit 42
      cp -p "$path" "$tmp" && cat > "$tmp" && mv -f "$tmp" "$path"
    ' \
      sh "$path" "$target_hash" < "$merged" \
      || die "Library config changed during delta merge or could not be updated"
  fi
  cmp -s "$merged" <(kc exec "$pod" -c "$cont" -- cat "$path") || die "Library config delta readback verification failed"
  kc rollout restart "deployment/${release}-library" || die "Could not restart Library after restoring configOverride.properties"
  kc rollout status "deployment/${release}-library" --timeout=300s || die "Library rollout did not complete after restoring configOverride.properties"
  pod=$(pod_for_tier "$release" library) || die "No running library pod found after restore; cannot retain custom plugins"
  cont=$(container_for_pod "$pod")
  library_config_matches_after_rollout "$merged" "$pod" "$cont" "$path" || die "Library configOverride.properties changed after rollout restart"
  log "Delta-merged and verified Library configOverride.properties after rollout"
}

restore_mobile_config() { # $1=release $2=output dir
  local release="$1" out_dir="$2" pod cont tmp source target plan
  [[ -s "$out_dir/mobile-config.current.tgz" ]] || return 0
  pod=$(pod_for_tier "$release" mobile) || die "No running Mobile pod found after restore; cannot retain Mobile config"
  cont=$(container_for_pod "$pod")
  tmp=$(mktemp -d) || die "Could not create Mobile config delta workspace"
  source="$tmp/source"; target="$tmp/target"; plan="$tmp/plan.json"
  mkdir -p "$source" "$target"
  tar xzf "$out_dir/mobile-config.current.tgz" -C "$source" || die "Could not unpack captured Mobile config"
  kc exec "$pod" -c "$cont" -- tar czf - -C /usr/local/tomcat/webapps/0/WEB-INF/xml mobile > "$tmp/target.tgz" || die "Could not read recreated Mobile config"
  tar xzf "$tmp/target.tgz" -C "$target" || die "Could not unpack recreated Mobile config"
  python3 "$SCRIPT_DIR/lib/nfs-config-delta.py" mobile "$source/mobile" "$target/mobile" "$plan" || die "Could not delta-merge Mobile config"
  tar czf "$out_dir/mobile-config.delta-merged.tgz" -C "$target" mobile || die "Could not persist expected Mobile config delta"
  while IFS= read -r file; do
    [[ -n "$file" ]] || continue
    atomic_remote_write "$pod" "$cont" "/usr/local/tomcat/webapps/0/WEB-INF/xml/mobile/$file" "$target/mobile/$file" \
      || die "Could not atomically add Mobile config $file"
  done < <(python3 -c 'import json,sys; print("\n".join(json.load(open(sys.argv[1]))["files"]))' "$plan")
  index=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["index"] or "")' "$plan")
  if [[ -n "$index" ]]; then
    atomic_remote_write "$pod" "$cont" "/usr/local/tomcat/webapps/0/WEB-INF/xml/mobile/$index" "$target/mobile/$index" \
      || die "Could not atomically merge Mobile config index"
  fi
  kc rollout restart "deployment/${release}-mobile" || die "Could not restart Mobile after config delta"
  kc rollout status "deployment/${release}-mobile" --timeout=300s || die "Mobile rollout did not complete after config delta"
  pod=$(pod_for_tier "$release" mobile) || die "No Mobile pod found after Mobile config rollout"
  cont=$(container_for_pod "$pod")
  kc exec "$pod" -c "$cont" -- tar czf - -C /usr/local/tomcat/webapps/0/WEB-INF/xml mobile > "$tmp/verify.tgz" || die "Could not read Mobile config after rollout"
  mkdir "$tmp/verify"; tar xzf "$tmp/verify.tgz" -C "$tmp/verify" || die "Could not unpack Mobile config after rollout"
  diff -r "$target/mobile" "$tmp/verify/mobile" >/dev/null || die "Mobile config delta verification failed after rollout"
  rm -rf "$tmp"
  log "Delta-merged and verified Mobile config after rollout"
}

verify_configs_after_final_rollout() { # $1=release $2=output dir
  local release="$1" out_dir="$2" pod cont path tmp
  path=/usr/local/tomcat/webapps/0/WEB-INF/classes/config/configOverride.properties
  if [[ -s "$out_dir/configOverride.properties.delta-merged" ]]; then
    pod=$(pod_for_tier "$release" library) || die "No Library pod found for final config verification"
    cont=$(container_for_pod "$pod")
    library_config_matches_after_rollout "$out_dir/configOverride.properties.delta-merged" "$pod" "$cont" "$path" \
      || die "Library configOverride.properties changed after final plugin rollout"
  fi
  [[ -s "$out_dir/mobile-config.delta-merged.tgz" ]] || return 0
  pod=$(pod_for_tier "$release" mobile) || die "No Mobile pod found for final config verification"
  cont=$(container_for_pod "$pod"); tmp=$(mktemp -d) || die "Could not create final Mobile verification workspace"
  mkdir -p "$tmp/expected" "$tmp/actual"
  tar xzf "$out_dir/mobile-config.delta-merged.tgz" -C "$tmp/expected" || die "Could not unpack expected Mobile config"
  kc exec "$pod" -c "$cont" -- tar czf - -C /usr/local/tomcat/webapps/0/WEB-INF/xml mobile > "$tmp/actual.tgz" \
    || die "Could not read Mobile config after final plugin rollout"
  tar xzf "$tmp/actual.tgz" -C "$tmp/actual" || die "Could not unpack final Mobile config"
  diff -r "$tmp/expected/mobile" "$tmp/actual/mobile" >/dev/null || die "Mobile config changed after final plugin rollout"
  rm -rf "$tmp"
}

normalize_library_config() {
  sed -E 's#^(identityToken\.secretKey[=:]).*#\1<runtime-managed>#'
}

library_config_matches_after_rollout() { # $1=expected $2=pod $3=container $4=path
  local expected="$1" pod="$2" cont="$3" path="$4"
  cmp -s <(normalize_library_config < "$expected") \
    <(kc exec "$pod" -c "$cont" -- cat "$path" | normalize_library_config)
}

restart_and_verify_plugin_tiers() { # $1=release $2=output dir
  local release="$1" out_dir="$2" label tier archive parent pod cont
  for tier in library biweb mobile; do
    kc rollout restart "deployment/${release}-${tier}" || die "Could not restart $tier after restoring plugins"
    kc rollout status "deployment/${release}-${tier}" --timeout=300s || die "$tier rollout did not complete after restoring plugins"
  done
  for label in canonical library biweb mobile; do
    tier="$label"; parent=/usr/local/tomcat/webapps/0
    archive="$out_dir/plugins-capture/${label}-webapps0-plugins.tgz"
    [[ "$label" == canonical ]] && { tier=library; parent=/data; archive="$out_dir/plugins-capture/persistent-plugins.tgz"; }
    [[ -s "$archive" ]] || continue
    pod=$(pod_for_tier "$release" "$tier") || die "No running $tier pod found after plugin rollout"
    cont=$(container_for_pod "$pod")
    verify_plugin_manifest "$pod" "$cont" "$parent/plugins" "$archive.manifest"
  done
  log "Restarted and verified Library, BI Web, and Mobile plugin tiers"
}

wait_for_running_states() { # $1=CR name $2=max attempts $3=stage
  local cr_name="$1" max_attempts="$2" stage="$3" controller environment i
  local poll_seconds="${MIGRATE_STATUS_POLL_SECONDS:-30}"
  [[ "$poll_seconds" =~ ^[0-9]+$ ]] || die "MIGRATE_STATUS_POLL_SECONDS must be a non-negative integer"
  for ((i = 1; i <= max_attempts; i++)); do
    controller=$(kc get mstrenvironment "$cr_name" -o jsonpath='{.status.controllerState}' 2>/dev/null)
    environment=$(kc get mstrenvironment "$cr_name" -o jsonpath='{.status.environmentStatus}' 2>/dev/null)
    [[ "$controller/$environment" == "RUNNING/RUNNING" ]] && return 0
    sleep "$poll_seconds"
  done
  die "Environment controllerState/environmentStatus is not RUNNING/RUNNING $stage (last: ${controller:-?}/${environment:-?})"
}

post_restore_needs_running() { # $1=output dir
  local out_dir="$1" archive
  for archive in "$out_dir/plugins-capture/"*.tgz "$out_dir/odbc.ini.current" "$out_dir/configOverride.properties.current" "$out_dir/mobile-config.current.tgz"; do
    [[ -s "$archive" || -e "$archive" ]] && return 0
  done
  return 1
}

restore_retained_state() { # $1=status $2=release $3=output $4=ns input $5=eks dir $6=script dir
  local status="$1"
  [[ "$status" == RUNNING ]] || return 0
  restore_captured_odbc "$3" "$4" "$5" "$6"
  restore_library_config "$2" "$3"
  restore_mobile_config "$2" "$3"
  restore_retained_plugins "$2" "$3"
  restart_and_verify_plugin_tiers "$2" "$3"
  verify_configs_after_final_rollout "$2" "$3"
}
