#!/usr/bin/env bash
# iOS Simulator side of mobile-app: fetch the Library build from the share, install/upgrade it.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
. "$SCRIPT_DIR/lib/env.sh"
# shellcheck source=/dev/null
. "$SCRIPT_DIR/lib/ca-cert.sh"

SMB_HOST="10.197.82.157"
SMB_SHARE="Automation/TestSuites"
APP_REL="extract/Release-iphonesimulator/MicroStrategy.app"
DEFAULT_DEVICE="${QA_IOS_SIM_DEVICE:-iPhone 18 Pro}"

latest_app() { printf '%s/ios/%s/latest/%s\n' "$BUILDS_ROOT" "$1" "$APP_REL"; }
bundle_id() { /usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$1/Info.plist"; }
app_version() { xcrun simctl listapps "$1" 2>/dev/null | mobile_parse_listapps_version "$2"; }

# --- ios-fetch -------------------------------------------------------------
mount_share() {
  [ -n "${QA_IOS_BUILD_SMB_USER:-}" ] && [ -n "${QA_IOS_BUILD_SMB_PASS:-}" ] \
    || die "QA_IOS_BUILD_SMB_USER / QA_IOS_BUILD_SMB_PASS missing from .env"
  mount_smbfs -o rdonly -N \
    "//${QA_IOS_BUILD_SMB_USER}:${QA_IOS_BUILD_SMB_PASS}@${SMB_HOST}/${SMB_SHARE}" "$1" 2>/dev/null \
    || die "could not mount smb://${SMB_HOST}/${SMB_SHARE} (VPN? credentials?)"
}

copy_build() { # $1 share zip, $2 dest dir, $3 force
  local size_src size_dst
  size_src="$(stat -f %z "$1")"
  size_dst="$(stat -f %z "$2/MicroStrategy.zip" 2>/dev/null || echo 0)"
  if [ "$size_src" = "$size_dst" ] && [ "$3" != 1 ]; then
    info "already have $(basename "$2") (same size); skipping copy"; return 0
  fi
  mkdir -p "$2"
  info "copying $(( size_src / 1048576 )) MB to $2 ..."
  cp "$1" "$2/MicroStrategy.zip"
  [ -f "$(dirname "$1")/status.txt" ] && cp "$(dirname "$1")/status.txt" "$2/" || true
}

extract_app() { # $1 dest dir
  [ -d "$1/$APP_REL" ] && return 0
  info "extracting MicroStrategy.app ..."
  mkdir -p "$1/extract"
  tar -xzf "$1/MicroStrategy.zip" -C "$1/extract" 'Release-iphonesimulator/MicroStrategy.app/*'
}

ios_fetch() {
  local branch=m2021 force=0 mnt src stamp dest
  while [ $# -gt 0 ]; do
    case "$1" in
      --branch) branch="$2"; shift 2 ;;
      --force) force=1; shift ;;
      *) die "ios-fetch: unknown option $1" ;;
    esac
  done
  mobile_valid_branch "$branch" || die "invalid branch: $branch"
  mnt="$(mktemp -d)"
  trap 'umount "'"$mnt"'" 2>/dev/null; rmdir "'"$mnt"'" 2>/dev/null' EXIT
  mount_share "$mnt"
  src="$mnt/$(mobile_ios_share_subpath "$branch")"
  [ -f "$src" ] || die "no build at smb://${SMB_HOST}/${SMB_SHARE}/$(mobile_ios_share_subpath "$branch")"
  stamp="$(mobile_stamp_from_epoch "$(stat -f %m "$src")")"
  dest="$(mobile_build_dir "$REPO_ROOT" ios "$branch" "$stamp")"
  copy_build "$src" "$dest" "$force"
  umount "$mnt"
  extract_app "$dest"
  ln -sfn "$dest" "$BUILDS_ROOT/ios/$branch/latest"
  report_app "$dest/$APP_REL"
}

report_app() {
  local p="$1/Info.plist"
  printf 'APP_PATH=%s\n' "$1"
  printf 'BUNDLE_ID=%s\nVERSION=%s (%s)\n' "$(bundle_id "$1")" \
    "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$p")" \
    "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$p")"
}

# --- ios-install -----------------------------------------------------------
resolve_udid() { # name or UDID -> UDID of an available simulator
  if printf '%s' "$1" | grep -Eq '^[0-9A-F-]{36}$'; then printf '%s\n' "$1"; return; fi
  xcrun simctl list devices available \
    | grep -F "    $1 (" | head -1 | grep -oE '[0-9A-F-]{36}' \
    || die "no available simulator named '$1' (xcrun simctl list devices available)"
}

boot_device() {
  xcrun simctl boot "$1" 2>/dev/null || true
  xcrun simctl bootstatus "$1" -b >/dev/null
}

ios_install() {
  local branch=m2021 app="" device="$DEFAULT_DEVICE" clean=0 launch=0 udid id before after
  while [ $# -gt 0 ]; do
    case "$1" in
      --app) app="$2"; shift 2 ;;
      --branch) branch="$2"; shift 2 ;;
      --device) device="$2"; shift 2 ;;
      --clean) clean=1; shift ;;
      --launch) launch=1; shift ;;
      *) die "ios-install: unknown option $1" ;;
    esac
  done
  [ -n "$app" ] || app="$(latest_app "$branch")"
  [ -d "$app" ] || die "no app at $app (run ios-fetch first, or pass --app)"
  udid="$(resolve_udid "$device")"
  id="$(bundle_id "$app")"
  boot_device "$udid"
  before="$(app_version "$udid" "$id")"
  if [ "$clean" = 1 ] && [ -n "$before" ]; then
    xcrun simctl uninstall "$udid" "$id"; info "uninstalled $id (clean install)"
  fi
  xcrun simctl install "$udid" "$app"
  after="$(app_version "$udid" "$id")"
  printf 'DEVICE=%s %s\nBUNDLE_ID=%s\nBEFORE=%s\nAFTER=%s\nMODE=%s\n' "$device" "$udid" "$id" \
    "${before:-not installed}" "$after" "$([ "$clean" = 1 ] && echo clean || echo upgrade-in-place)"
  [ "$launch" = 1 ] && xcrun simctl launch "$udid" "$id" >/dev/null && info "launched $id"
  return 0
}

# --- ios-cert / ios-connect -------------------------------------------------
ios_cert() {
  local device="$DEFAULT_DEVICE" cert="" udid path
  while [ $# -gt 0 ]; do
    case "$1" in
      --device) device="$2"; shift 2 ;;
      --cert) cert="$2"; shift 2 ;;
      *) die "ios-cert: unknown option $1" ;;
    esac
  done
  path="$(fetch_ca_cert "$cert")"
  udid="$(resolve_udid "$device")"
  boot_device "$udid"
  xcrun simctl keychain "$udid" add-root-cert "$path"
  printf 'DEVICE=%s %s\nCA_CERT=%s\nTRUST=added as root certificate\n' "$device" "$udid" "$path"
}

ios_connect() {
  local device="$DEFAULT_DEVICE" url="" udid link
  while [ $# -gt 0 ]; do
    case "$1" in
      --device) device="$2"; shift 2 ;;
      --url) url="$2"; shift 2 ;;
      *) die "ios-connect: unknown option $1" ;;
    esac
  done
  link="$(library_link "$url")"
  udid="$(resolve_udid "$device")"
  boot_device "$udid"
  xcrun simctl openurl "$udid" "$link"
  printf 'DEVICE=%s %s\nLINK=%s\n' "$device" "$udid" "$link"
  info "iOS may ask 'Open in \"Strategy Library\"?' — tap Open (see SKILL.md: driving the apps)."
}

# --- ios-status ------------------------------------------------------------
ios_status() {
  local id="${QA_IOS_BUNDLE_ID:-com.microstrategy.ipad}"
  xcrun simctl list devices booted | grep -E '\(Booted\)' | while IFS= read -r line; do
    local udid name
    udid="$(printf '%s' "$line" | grep -oE '[0-9A-F-]{36}')"
    name="$(printf '%s' "$line" | sed -E 's/^ +//; s/ \([0-9A-F-]{36}\).*//')"
    printf 'ios  %-28s %s  %s\n' "$name" "$udid" "$(app_version "$udid" "$id" || true)"
  done
}

case "${1:-}" in
  ios-fetch) shift; ios_fetch "$@" ;;
  ios-install) shift; ios_install "$@" ;;
  ios-status) ios_status ;;
  ios-cert) shift; ios_cert "$@" ;;
  ios-connect) shift; ios_connect "$@" ;;
  *) die "ios.sh: unknown command ${1:-}" ;;
esac
