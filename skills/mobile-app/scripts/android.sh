#!/usr/bin/env bash
# Android side of mobile-app: SDK packages, an emulator (AVD), install/upgrade of the Library APK.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=/dev/null
. "$SCRIPT_DIR/lib/env.sh"

export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}"
export ANDROID_HOME="$ANDROID_SDK_ROOT"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}"
# avdmanager resolves the SDK from its own location, so prefer the copy inside the SDK
# (sdkmanager "cmdline-tools;latest"); the Homebrew cask copy only bootstraps it.
CMDLINE_BIN="${ANDROID_CMDLINE_BIN:-$ANDROID_SDK_ROOT/cmdline-tools/latest/bin}"
[ -x "$CMDLINE_BIN/avdmanager" ] || CMDLINE_BIN=/opt/homebrew/share/android-commandlinetools/cmdline-tools/latest/bin
export PATH="$ANDROID_SDK_ROOT/platform-tools:$ANDROID_SDK_ROOT/emulator:$CMDLINE_BIN:$JAVA_HOME/bin:$PATH"

API="${QA_ANDROID_API:-36}"
IMAGE="system-images;android-${API};google_apis;arm64-v8a"
PKG_FILE="$BUILDS_ROOT/android/package.txt"

need() { command -v "$1" >/dev/null 2>&1 || die "$1 not found (run android-setup; see SKILL.md)"; }
aapt2_bin() { ls -d "$ANDROID_SDK_ROOT"/build-tools/*/aapt2 2>/dev/null | sort -V | tail -1; }
installed_version() { adb -s "$1" shell dumpsys package "$2" 2>/dev/null | mobile_parse_dumpsys_version; }
# shellcheck source=/dev/null
. "$SCRIPT_DIR/lib/android-fetch.sh"
# shellcheck source=/dev/null
. "$SCRIPT_DIR/lib/ca-cert.sh"

# --- android-setup ---------------------------------------------------------
android_setup() {
  need sdkmanager
  local bt
  bt="$(sdkmanager --sdk_root="$ANDROID_SDK_ROOT" --list 2>/dev/null \
    | grep -oE '^ *build-tools;[0-9.]+ ' | awk '{print $1}' | sort -t';' -k2,2V | tail -1)"
  # No auto-accept: licenses are the operator's decision (sdkmanager --licenses).
  sdkmanager --sdk_root="$ANDROID_SDK_ROOT" "cmdline-tools;latest" platform-tools emulator \
    "platforms;android-${API}" "$bt" "$IMAGE" </dev/null \
    || die "sdkmanager failed; if it asked about licenses, run: sdkmanager --sdk_root=$ANDROID_SDK_ROOT --licenses"
}

# --- android-avd -----------------------------------------------------------
create_avd() { # $1 name
  avdmanager list avd -c 2>/dev/null | grep -qx "$1" && return 0
  info "creating AVD $1 ($IMAGE, ${QA_ANDROID_DEVICE:-pixel_9})"
  echo no | avdmanager create avd -n "$1" -k "$IMAGE" -d "${QA_ANDROID_DEVICE:-pixel_9}" >/dev/null
  printf 'hw.keyboard=yes\ndisk.dataPartition.size=8G\n' >> "$HOME/.android/avd/$1.avd/config.ini"
}

wait_boot() { # $1 serial
  adb -s "$1" wait-for-device
  local i=0
  until [ "$(adb -s "$1" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
    i=$((i + 1)); [ "$i" -gt 150 ] && die "emulator $1 did not finish booting in 5 min"
    sleep 2
  done
}

start_emulator() { # $1 name, $2 headless, $3 proxy
  local log="$BUILDS_ROOT/android/emulator-$1.log" args="-avd $1 -no-snapshot-save -no-boot-anim"
  mkdir -p "$BUILDS_ROOT/android"
  [ "$2" = 1 ] && args="$args -no-window"
  [ -n "$3" ] && args="$args -http-proxy $3"
  # shellcheck disable=SC2086
  nohup emulator $args >"$log" 2>&1 &
  info "emulator starting (log: $log)"
  local serial=""
  for _ in $(seq 1 60); do
    serial="$(adb devices | awk '/^emulator-/{print $1; exit}')"; [ -n "$serial" ] && break; sleep 2
  done
  [ -n "$serial" ] || die "emulator did not register with adb; see $log"
  wait_boot "$serial"
  printf 'SERIAL=%s\n' "$serial"
}

android_avd() {
  local name=BCIN_Phone start=0 headless=0 proxy=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --name) name="$2"; shift 2 ;;
      --start) start=1; shift ;;
      --headless) headless=1; shift ;;
      --proxy) proxy="$2"; shift 2 ;;
      *) die "android-avd: unknown option $1" ;;
    esac
  done
  need avdmanager; need emulator; need adb
  create_avd "$name"
  printf 'AVD=%s\n' "$name"
  [ "$start" = 1 ] && start_emulator "$name" "$headless" "$proxy"
  return 0
}

# --- android-install -------------------------------------------------------
default_serial() {
  local n; n="$(adb devices | awk 'NR>1 && $2=="device"' | wc -l | tr -d ' ')"
  [ "$n" = 1 ] || die "need exactly one connected device/emulator (found $n); pass --serial"
  adb devices | awk 'NR>1 && $2=="device"{print $1; exit}'
}

archive_apk() { # $1 apk, $2 versionName -> archived path (fetched builds are already archived)
  case "$(cd "$(dirname "$1")" && pwd -P)/" in "$(cd "$BUILDS_ROOT" && pwd -P)"/*) printf '%s\n' "$1"; return ;; esac
  local dir="$BUILDS_ROOT/android/manual/$2"
  mkdir -p "$dir"
  [ -f "$dir/$(basename "$1")" ] || cp "$1" "$dir/"
  printf '%s\n' "$dir/$(basename "$1")"
}

android_install() {
  local apk="" branch=m2021 serial="" clean=0 launch=0 meta pkg vn before after aapt
  while [ $# -gt 0 ]; do
    case "$1" in
      --apk) apk="$2"; shift 2 ;;
      --branch) branch="$2"; shift 2 ;;
      --serial) serial="$2"; shift 2 ;;
      --clean) clean=1; shift ;;
      --launch) launch=1; shift ;;
      *) die "android-install: unknown option $1" ;;
    esac
  done
  [ -n "$apk" ] || apk="$(latest_apk "$branch")"
  [ -f "$apk" ] || die "android-install: no APK at ${apk} (run android-fetch --branch $branch, or pass --apk)"
  need adb; aapt="$(aapt2_bin)"; [ -n "$aapt" ] || die "aapt2 not found (run android-setup)"
  meta="$("$aapt" dump badging "$apk" 2>/dev/null | mobile_parse_badging)"
  [ -n "$meta" ] || die "could not read package info from $apk"
  pkg="${meta%% *}"; vn="$(printf '%s' "$meta" | awk '{print $2}')"
  [ -n "$serial" ] || serial="$(default_serial)"
  apk="$(archive_apk "$apk" "$vn")"
  before="$(installed_version "$serial" "$pkg")"
  if [ "$clean" = 1 ] && [ -n "$before" ]; then
    adb -s "$serial" uninstall "$pkg" >/dev/null; info "uninstalled $pkg (clean install)"
  fi
  adb -s "$serial" install -r -g "$apk" >/dev/null
  after="$(installed_version "$serial" "$pkg")"
  printf '%s\n' "$pkg" > "$PKG_FILE"
  printf 'SERIAL=%s\nAPK=%s\nPACKAGE=%s\nABIS=%s\nBEFORE=%s\nAFTER=%s\nMODE=%s\n' "$serial" "$apk" "$pkg" \
    "$(printf '%s' "$meta" | awk '{print $4}')" "${before:-not installed}" "$after" \
    "$([ "$clean" = 1 ] && echo clean || echo upgrade-in-place)"
  [ "$launch" = 1 ] && adb -s "$serial" shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 \
    && info "launched $pkg"
  return 0
}

# --- android-status --------------------------------------------------------
# --- android-cert / android-connect -----------------------------------------
android_cert() {
  local serial="" cert="" path name
  while [ $# -gt 0 ]; do
    case "$1" in
      --serial) serial="$2"; shift 2 ;;
      --cert) cert="$2"; shift 2 ;;
      *) die "android-cert: unknown option $1" ;;
    esac
  done
  need adb
  path="$(fetch_ca_cert "$cert")"
  [ -n "$serial" ] || serial="$(default_serial)"
  name="$(basename "$path")"
  adb -s "$serial" push "$path" "/sdcard/Download/$name" >/dev/null
  adb -s "$serial" shell am start -a android.settings.SECURITY_SETTINGS >/dev/null
  printf 'SERIAL=%s\nCA_CERT=/sdcard/Download/%s\nNEXT=install it as a CA certificate in Settings (Android only allows this through the Settings UI)\n' "$serial" "$name"
  info "Settings path: More security & privacy > Encryption & credentials > Install a certificate > CA certificate > INSTALL ANYWAY > Downloads > $name"
  info "Verify: Encryption & credentials > Trusted credentials > User lists 'MicroStrategy Root Certificate Authority'."
}

android_connect() {
  local serial="" url="" link
  while [ $# -gt 0 ]; do
    case "$1" in
      --serial) serial="$2"; shift 2 ;;
      --url) url="$2"; shift 2 ;;
      *) die "android-connect: unknown option $1" ;;
    esac
  done
  need adb
  link="$(library_link "$url")"
  [ -n "$serial" ] || serial="$(default_serial)"
  adb -s "$serial" shell "am start -a android.intent.action.VIEW -d '$link'" >/dev/null
  printf 'SERIAL=%s\nLINK=%s\n' "$serial" "$link"
}

android_status() {
  command -v adb >/dev/null 2>&1 || { info "android: adb not installed"; return 0; }
  local pkg="${QA_ANDROID_PACKAGE:-$(cat "$PKG_FILE" 2>/dev/null || true)}"
  adb devices | awk 'NR>1 && $2=="device"{print $1}' | while IFS= read -r s; do
    printf 'android  %-20s %s  %s\n' "$s" "${pkg:-<no apk installed yet>}" \
      "$([ -n "$pkg" ] && installed_version "$s" "$pkg" || true)"
  done
}

case "${1:-}" in
  android-setup) android_setup ;;
  android-avd) shift; android_avd "$@" ;;
  android-fetch) shift; android_fetch "$@" ;;
  android-install) shift; android_install "$@" ;;
  android-status) android_status ;;
  android-cert) shift; android_cert "$@" ;;
  android-connect) shift; android_connect "$@" ;;
  *) die "android.sh: unknown command ${1:-}" ;;
esac
