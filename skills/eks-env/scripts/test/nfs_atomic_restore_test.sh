#!/usr/bin/env bash
# Unit coverage for archive-derived plugin snapshots and atomic restore streams.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
pass=0; fail=0
note() { echo "$1"; [[ "$1" == PASS* ]] && pass=$((pass + 1)) || fail=$((fail + 1)); }
die() { echo "ERROR: $*" >&2; return 1; }
log() { :; }

source "$SCRIPTS/lib/nfs-capture.sh"
source "$SCRIPTS/lib/nfs-plugin-retention.sh"
source "$SCRIPTS/lib/nfs-post-restore.sh"

# Execute the remote command locally. In partial mode, simulate a broken stdin
# stream: only a prefix reaches the remote temp file.
capture_exec() {
  while [[ "$1" != -- ]]; do shift; done
  shift
  if [[ "${PARTIAL_STREAM:-0}" -eq 1 ]]; then
    head -c 3 | "$@"
  else
    "$@"
  fi
}

mkdir -p "$TMP/source/plugins/Sankey/empty"
printf 'captured payload\n' > "$TMP/source/plugins/Sankey/plugin.js"
ln -s plugin.js "$TMP/source/plugins/Sankey/current.js"
tar czf "$TMP/plugins.tgz" -C "$TMP/source" plugins

manifest_from_plugin_archive "$TMP/plugins.tgz" "$TMP/archive.manifest"
archive_rc=$?
expected_hash=$(sha256sum "$TMP/source/plugins/Sankey/plugin.js" | awk '{print $1}')
if [[ "$archive_rc" -eq 0 ]] \
  && grep -qx "FILE $expected_hash ./Sankey/plugin.js" "$TMP/archive.manifest" \
  && grep -qx 'DIR ./Sankey/empty' "$TMP/archive.manifest" \
  && grep -qx 'LINK ./Sankey/current.js -> plugin.js' "$TMP/archive.manifest"; then
  note "PASS plugin manifest is derived exactly from the captured archive"
else
  note "FAIL plugin manifest is not an exact archive snapshot"
fi

printf 'original target\n' > "$TMP/target.ini"
printf 'replacement target\n' > "$TMP/replacement.ini"
PARTIAL_STREAM=1 atomic_remote_write pod ctr "$TMP/target.ini" "$TMP/replacement.ini"
partial_rc=$?
if declare -F atomic_remote_write >/dev/null && [[ "$partial_rc" -ne 0 ]] \
  && cmp -s "$TMP/target.ini" <(printf 'original target\n') \
  && ! find "$TMP" -name '.target.ini.nfs-migrate.*' -print -quit | grep -q .; then
  note "PASS interrupted restore stream leaves the target byte-for-byte intact"
else
  note "FAIL interrupted restore stream changed the target (rc=$partial_rc)"
fi

PARTIAL_STREAM=0 atomic_remote_write pod ctr "$TMP/target.ini" "$TMP/replacement.ini"
write_rc=$?
if [[ "$write_rc" -eq 0 ]] && cmp -s "$TMP/target.ini" "$TMP/replacement.ini"; then
  note "PASS complete restore stream atomically replaces the target"
else
  note "FAIL complete restore stream was not applied (rc=$write_rc)"
fi

if awk '/^restore_library_config\(\)/,/^}/' "$SCRIPTS/lib/nfs-post-restore.sh" \
  | grep -q 'restore_exec -i' \
  && ! awk '/^restore_library_config\(\)/,/^}/' "$SCRIPTS/lib/nfs-post-restore.sh" \
    | grep -q 'kc exec -i'; then
  note "PASS Library delta mutation uses the bounded restore execution path"
else
  note "FAIL Library delta mutation bypasses the bounded restore execution path"
fi

mkdir -p "$TMP/plugin-root/.nfs-migrate-txn"
printf 'old plugin\n' > "$TMP/plugin-root/old.js"
apply_staged_plugin_root pod ctr "$TMP/plugin-root" \
  "$TMP/plugin-root/.nfs-migrate-txn/missing-stage" \
  "$TMP/plugin-root/.nfs-migrate-txn/backup"
apply_rc=$?
if [[ "$apply_rc" -ne 0 ]] && cmp -s "$TMP/plugin-root/old.js" <(printf 'old plugin\n'); then
  note "PASS failed plugin transaction rolls the original tree back"
else
  note "FAIL failed plugin transaction lost or changed the original tree (rc=$apply_rc)"
fi

echo
echo "summary: $pass passed, $fail failed"
exit "$fail"
