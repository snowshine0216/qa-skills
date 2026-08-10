#!/usr/bin/env bash
# Plugin capture, restoration, and exact manifest verification for NFS migration.
plugin_dirs_from_archive() {
  tar tzf "$1" | awk -F/ '$1 == "plugins" && $2 != "" { print $2 }' | sort -u
}
validate_plugin_archive() { # $1=label $2=archive
  local label="$1" archive="$2" dirs
  [[ -s "$archive" ]] || die "Plugin archive for $label is empty or missing: $archive"
  tar tzf "$archive" | grep -qx 'plugins/' \
    || die "Plugin archive for $label does not represent the plugin root: $archive"
  dirs=$(plugin_dirs_from_archive "$archive") || die "Plugin archive for $label is invalid: $archive"
  printf '%s\n' "$dirs" > "$archive.dirs"
}

manifest_from_plugin_archive() { # $1=archive $2=destination
  local archive="$1" destination="$2" tmp status=0
  tmp=$(mktemp -d) || return 1
  tar xzf "$archive" -C "$tmp" >/dev/null 2>&1 || status=1
  if [[ "$status" -eq 0 && -d "$tmp/plugins" ]]; then
    (
      cd "$tmp/plugins" || exit 1
      find . -print0 | sort -z | while IFS= read -r -d "" path; do
        if [[ -L "$path" ]]; then
          printf 'LINK %s -> %s\n' "$path" "$(readlink "$path")"
        elif [[ -d "$path" ]]; then
          printf 'DIR %s\n' "$path"
        elif [[ -f "$path" ]]; then
          printf 'FILE %s %s\n' "$(sha256sum "$path" | awk '{print $1}')" "$path"
        else
          printf 'OTHER %s\n' "$path"
        fi
      done
    ) > "$destination" || status=1
  else
    status=1
  fi
  command rm -rf "$tmp"
  return "$status"
}

plugin_manifest() { # $1=pod $2=container $3=root $4=destination
  capture_exec "$1" -c "$2" -- sh -c '
    cd "$1" && test -d . || exit 1; exclude=$2
    find . -print0 | sort -z | while IFS= read -r -d "" p; do
      if test -n "$exclude"; then
        case "$p" in "./$exclude"|"./$exclude/"*) continue ;; esac
      fi
      if test -L "$p"; then
        printf "LINK %s -> %s\\n" "$p" "$(readlink "$p")"
      elif test -d "$p"; then
        printf "DIR %s\\n" "$p"
      elif test -f "$p"; then
        set -- $(sha256sum "$p")
        printf "FILE %s %s\\n" "$1" "$p"
      else
        printf "OTHER %s\\n" "$p"
      fi
    done
  ' sh "$3" "${5:-}" > "$4" 2>/dev/null
}

verify_plugin_manifest() { # $1=pod $2=container $3=root $4=expected
  local actual="$4.actual"
  plugin_manifest "$1" "$2" "$3" "$actual"
  cmp -s "$4" "$actual" || die "Plugin manifest differs after restore at $3"
}

pod_for_tier() { # $1=release $2=library|biweb
  local release="$1" tier="$2" pod
  pod=$(kc get pods -o name 2>/dev/null | sed 's#pod/##' | grep -E -- "^${release}-${tier}-" | grep -v -- '-init-' | head -1)
  [[ -n "$pod" ]] || return 1
  printf '%s\n' "$pod"
}

container_for_pod() {
  local pod="$1" cont
  cont=$(kc get pod "$pod" -o jsonpath='{.spec.containers[0].name}' 2>/dev/null)
  [[ -n "$cont" ]] || die "Could not resolve the application container for pod $pod"
  printf '%s\n' "$cont"
}

capture_plugin_root() { # $1=pod $2=container $3=source parent $4=archive $5=label
  local pod="$1" cont="$2" parent="$3" archive="$4" label="$5"
  if ! capture_exec "$pod" -c "$cont" -- test -d "$parent/plugins" >/dev/null 2>&1; then
    die "Could not inspect $label plugins on $pod; refusing to delete the old PVC"
  fi
  capture_exec "$pod" -c "$cont" -- tar czf - -C "$parent" plugins > "$archive" 2>/dev/null \
    || die "Could not capture $label plugins from $pod; refusing to delete the old PVC"
  validate_plugin_archive "$label" "$archive"
  manifest_from_plugin_archive "$archive" "$archive.manifest" \
    || die "Could not derive the $label plugin manifest from its captured archive"
  log "Captured $label plugins -> ${archive#"$OUT_DIR/"} ($(wc -c < "$archive" | tr -d ' ') bytes)"
}

capture_retained_plugins() { # $1=release $2=library pod $3=output dir
  local release="$1" library_pod="$2" out_dir="$3" library_cont biweb_pod biweb_cont mobile_pod mobile_cont
  [[ -n "$library_pod" ]] || die "No Library pod found; cannot capture canonical PVC plugins"
  mkdir -p "$out_dir/plugins-capture"
  library_cont=$(container_for_pod "$library_pod")
  capture_plugin_root "$library_pod" "$library_cont" /data "$out_dir/plugins-capture/persistent-plugins.tgz" canonical
  capture_plugin_root "$library_pod" "$library_cont" /usr/local/tomcat/webapps/0 "$out_dir/plugins-capture/library-webapps0-plugins.tgz" library
  biweb_pod=$(pod_for_tier "$release" biweb) || die "No BI Web pod found; this migration requires BI Web plugin retention"
  biweb_cont=$(container_for_pod "$biweb_pod")
  capture_plugin_root "$biweb_pod" "$biweb_cont" /usr/local/tomcat/webapps/0 "$out_dir/plugins-capture/biweb-webapps0-plugins.tgz" biweb
  mobile_pod=$(pod_for_tier "$release" mobile) || die "No Mobile pod found; this migration requires Mobile plugin retention"
  mobile_cont=$(container_for_pod "$mobile_pod")
  capture_plugin_root "$mobile_pod" "$mobile_cont" /usr/local/tomcat/webapps/0 "$out_dir/plugins-capture/mobile-webapps0-plugins.tgz" mobile
  validate_retained_plugin_archives "$out_dir"
}

validate_retained_plugin_archives() { # $1=output dir
  local out_dir="$1" label archive
  for label in canonical library biweb mobile; do
    archive="$out_dir/plugins-capture/${label}-webapps0-plugins.tgz"
    [[ "$label" == canonical ]] && archive="$out_dir/plugins-capture/persistent-plugins.tgz"
    [[ -e "$archive" ]] && validate_plugin_archive "$label" "$archive"
  done
}

restore_plugin_root() { # $1=release $2=label $3=archive $4=target parent
  local release="$1" label="$2" archive="$3" parent="$4" tier pod cont
  local root txn remote_archive stage backup staged_manifest
  [[ -s "$archive" ]] || die "Missing captured $label plugin archive; refusing to leave generated or stale plugins in place"
  validate_plugin_archive "$label" "$archive"
  tier="$label"; [[ "$label" == canonical ]] && tier=library
  pod=$(pod_for_tier "$release" "$tier") || die "No running $tier pod found after restore; cannot retain custom plugins"
  cont=$(container_for_pod "$pod")
  log "Restoring captured $label plugins to $pod ..."
  root="$parent/plugins"; txn="$root/.nfs-migrate-txn"
  remote_archive="$txn/archive.tgz"; stage="$txn/stage"; backup="$txn/backup"
  restore_exec "$pod" -c "$cont" -- mkdir "$txn" \
    || die "Stale $label plugin transaction state exists in $pod"
  atomic_remote_write "$pod" "$cont" "$remote_archive" "$archive" \
    || die "Could not stage the complete $label plugin archive in $pod"
  restore_exec "$pod" -c "$cont" -- sh -c '
    archive=$1 stage=$2
    mkdir "$stage" || exit 1
    trap '\''rm -rf "$stage"'\'' 1 2 15
    tar xzf "$archive" -C "$stage" && test -d "$stage/plugins"
  ' sh "$remote_archive" "$stage" || die "Could not unpack staged $label plugins in $pod"
  staged_manifest="$archive.manifest.staged"
  if ! plugin_manifest "$pod" "$cont" "$stage/plugins" "$staged_manifest" \
    || ! cmp -s "$archive.manifest" "$staged_manifest"; then
    cleanup_plugin_transaction "$pod" "$cont" "$txn"
    die "Staged $label plugin archive differs from its captured manifest"
  fi
  if ! apply_staged_plugin_root "$pod" "$cont" "$root" "$stage/plugins" "$backup"; then
    rollback_plugin_root "$pod" "$cont" "$root" "$backup" "$txn" \
      || die "Plugin apply failed and rollback is incomplete; backup remains at $backup"
    die "Could not transactionally apply $label plugins in $pod"
  fi
  if ! plugin_manifest "$pod" "$cont" "$root" "$staged_manifest" .nfs-migrate-txn \
    || ! cmp -s "$archive.manifest" "$staged_manifest"; then
    rollback_plugin_root "$pod" "$cont" "$root" "$backup" "$txn" \
      || die "Plugin verification failed and rollback is incomplete; backup remains at $backup"
    die "Plugin manifest differs after restore at $root"
  fi
  cleanup_plugin_transaction "$pod" "$cont" "$txn" \
    || die "Could not clean staged $label plugin transaction files in $pod"
  log "Verified captured $label plugin directories in $pod"
}

apply_staged_plugin_root() { # $1=pod $2=container $3=root $4=staged root $5=backup
  restore_exec "$1" -c "$2" -- sh -c '
    root=$1 staged=$2 backup=$3
    txn=${backup%/*}; mkdir "$backup" || exit 1
    rollback() {
      find "$root" -mindepth 1 -maxdepth 1 ! -path "$txn" -exec rm -rf {} +
      find "$backup" -mindepth 1 -maxdepth 1 -exec mv {} "$root/" \;
      rmdir "$backup" && : > "$txn/rolled-back"
    }
    trap rollback 0 1 2 15
    find "$root" -mindepth 1 -maxdepth 1 ! -path "$txn" -exec mv {} "$backup/" \; || exit 1
    find "$staged" -mindepth 1 -maxdepth 1 -exec mv {} "$root/" \; || exit 1
    trap - 0 1 2 15
  ' sh "$3" "$4" "$5"
}
rollback_plugin_root() { # $1=pod $2=container $3=root $4=backup $5=txn
  restore_exec "$1" -c "$2" -- sh -c '
    root=$1 backup=$2 txn=$3
    if test -e "$txn/rolled-back"; then rm -rf "$txn"; exit 0; fi
    test -d "$backup" || exit 1
    find "$root" -mindepth 1 -maxdepth 1 ! -path "$txn" -exec rm -rf {} +
    find "$backup" -mindepth 1 -maxdepth 1 -exec mv {} "$root/" \;
    rm -rf "$txn"
  ' sh "$3" "$4" "$5"
}

cleanup_plugin_transaction() { # $1=pod $2=container $3...=paths
  local pod="$1" cont="$2"; shift 2
  restore_exec "$pod" -c "$cont" -- rm -rf "$@"
}

restore_retained_plugins() { # $1=release $2=output dir
  local release="$1" out_dir="$2"
  restore_plugin_root "$release" canonical "$out_dir/plugins-capture/persistent-plugins.tgz" /data
  restore_plugin_root "$release" library "$out_dir/plugins-capture/library-webapps0-plugins.tgz" /usr/local/tomcat/webapps/0
  restore_plugin_root "$release" biweb "$out_dir/plugins-capture/biweb-webapps0-plugins.tgz" /usr/local/tomcat/webapps/0
  restore_plugin_root "$release" mobile "$out_dir/plugins-capture/mobile-webapps0-plugins.tgz" /usr/local/tomcat/webapps/0
}
