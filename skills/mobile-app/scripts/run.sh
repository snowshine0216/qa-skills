#!/usr/bin/env bash
# mobile-app: fetch, install, and upgrade the Library iOS (Simulator) and Android (emulator/device) apps.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3

usage() {
  cat >&2 <<'EOF'
Usage: bash skills/mobile-app/scripts/run.sh <command> [options]

iOS (Simulator):
  ios-fetch       [--branch m2021] [--force]          copy MicroStrategy.zip from the build share, extract the .app
  ios-install     [--app PATH | --branch m2021] [--device NAME|UDID] [--clean] [--launch]
                                                      install or upgrade in place (--clean = uninstall first)
  ios-cert        [--device NAME|UDID] [--cert PATH]  trust the MicroStrategy root CA (downloads ota.crt by default)
  ios-connect     --url LIBRARY_URL [--device NAME|UDID]
                                                      point the app at a Library server or .../app/config/<appId>
  ios-status                                          app version on every booted simulator

Android (emulator or USB device):
  android-setup                                       install SDK packages (licenses must already be accepted)
  android-avd     [--name BCIN_Phone] [--start] [--headless] [--proxy HOST:PORT]
  android-fetch   [--branch m2021] [--force]          copy MicroStrategy-release.apk from the APK hub share, verify it
  android-install [--apk PATH | --branch m2021] [--serial SERIAL] [--clean] [--launch]
                                                      install or upgrade in place (--clean = uninstall first)
  android-cert    [--serial SERIAL] [--cert PATH]     push the root CA and open Settings to install it
  android-connect --url LIBRARY_URL [--serial SERIAL] point the app at a Library server or .../app/config/<appId>
  android-status                                      app version on every connected device

  status                                              ios-status + android-status
EOF
}

cmd="${1:-}"
[ $# -gt 0 ] && shift
case "$cmd" in
  ios-fetch | ios-install | ios-status | ios-cert | ios-connect) exec bash "$SCRIPT_DIR/ios.sh" "$cmd" "$@" ;;
  android-setup | android-avd | android-fetch | android-install | android-status | android-cert | android-connect) exec bash "$SCRIPT_DIR/android.sh" "$cmd" "$@" ;;
  status) bash "$SCRIPT_DIR/ios.sh" ios-status; bash "$SCRIPT_DIR/android.sh" android-status ;;
  -h | --help | help) usage ;;
  *) usage; exit 2 ;;
esac
