#!/usr/bin/env bash
# Bash unit tests for skills/mobile-app: pure helpers + CLI usage contract.
# No simulator, emulator, network, or SMB access is needed.
set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SKILL="$REPO_ROOT/skills/mobile-app"
# shellcheck source=/dev/null
. "$SKILL/scripts/lib/helpers.sh"

PASSED=0
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }
eq() { [ "$1" = "$2" ] || fail "$3: expected [$2] got [$1]"; PASSED=$((PASSED + 1)); }

# --- build folder layout -------------------------------------------------
eq "$(mobile_build_dir /r ios m2021 20261106-1904)" \
  "/r/output/mobile-builds/ios/m2021/20261106-1904" "build dir layout"
eq "$(TZ=UTC mobile_stamp_from_epoch 1793991600)" "20261106-1900" "stamp from epoch (UTC)"

# --- share path of an iOS Library build (mirrors iOS-Automation GetBuild.sh) --
eq "$(mobile_ios_share_subpath m2021)" \
  "Github/UItesting_Build/Library/m2021/MicroStrategy.zip" "share subpath"

# --- Android APK share layout (smb://<hub>/Hub, same folder CI agents read) ----
eq "$(mobile_android_share_subdir m2021)" \
  "auto/library/apk/official/latest/m2021" "android share subdir"
eq "$(printf 'CURRENT_VERSION=11.6.1200.00007\n' | mobile_parse_current_version)" \
  "11.6.1200.00007" "CurrentVersion.txt parse"
eq "$(printf 'FOO=1\r\nCURRENT_VERSION=11.6.1100.00009\r\n' | mobile_parse_current_version)" \
  "11.6.1100.00009" "CurrentVersion.txt parse with CRLF and other keys"
eq "$(printf 'garbage\n' | mobile_parse_current_version)" "" "CurrentVersion.txt without version"

# --- branch names are validated (they become path segments) --------------
mobile_valid_branch m2021 || fail "m2021 should be valid"
mobile_valid_branch doxie_m2021_Xcode27_iOS27 || fail "underscored branch should be valid"
if mobile_valid_branch '../etc'; then fail "path traversal accepted"; fi
if mobile_valid_branch ''; then fail "empty branch accepted"; fi
PASSED=$((PASSED + 4))

# --- aapt2 badging parse ------------------------------------------------
BADGING="package: name='com.microstrategy.android.webapp' versionCode='1161200075' versionName='11.6.1200.0075' platformBuildVersionName='16'
sdkVersion:'28'
native-code: 'arm64-v8a' 'armeabi-v7a'"
eq "$(printf '%s\n' "$BADGING" | mobile_parse_badging)" \
  "com.microstrategy.android.webapp 11.6.1200.0075 1161200075 arm64-v8a,armeabi-v7a" "badging parse"
eq "$(printf '%s\n' "package: name='x.y' versionCode='1' versionName='1.0'" | mobile_parse_badging)" \
  "x.y 1.0 1 -" "badging without native code"

# --- dumpsys package version parse ---------------------------------------
DUMPSYS="    versionCode=1161200075 minSdk=28 targetSdk=35
    versionName=11.6.1200.0075"
eq "$(printf '%s\n' "$DUMPSYS" | mobile_parse_dumpsys_version)" "11.6.1200.0075 1161200075" "dumpsys parse"
eq "$(printf '' | mobile_parse_dumpsys_version)" "" "dumpsys parse when not installed"

# --- simctl listapps parse -----------------------------------------------
LISTAPPS='    "com.apple.Bridge" =     {
        CFBundleShortVersionString = "1.0";
        CFBundleVersion = "1";
    };
    "com.microstrategy.ipad" =     {
        ApplicationType = User;
        CFBundleShortVersionString = "11.6.1200i";
        CFBundleVersion = "11.6.1200.75294";
    };'
eq "$(printf '%s\n' "$LISTAPPS" | mobile_parse_listapps_version com.microstrategy.ipad)" \
  "11.6.1200i 11.6.1200.75294" "listapps parse"
eq "$(printf '%s\n' "$LISTAPPS" | mobile_parse_listapps_version com.absent.app)" "" "listapps parse absent"

# --- Library server link (dossier:// deep link both apps register) ----------
eq "$(mobile_urlencode 'https://h.example.com/MicroStrategyLibrary/app/config/AB12')" \
  "https%3A%2F%2Fh.example.com%2FMicroStrategyLibrary%2Fapp%2Fconfig%2FAB12" "urlencode reserved chars"
eq "$(mobile_urlencode 'a b&c=d~e_f.g-h')" "a%20b%26c%3Dd~e_f.g-h" "urlencode keeps unreserved, encodes space & ="
eq "$(mobile_library_deeplink 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary')" \
  "dossier://?url=https%3A%2F%2Ftec-l-1183620.labs.microstrategy.com%2FMicroStrategyLibrary" "library deep link"
set +e
mobile_library_deeplink 'ftp://x/y' >/dev/null 2>&1; dl_bad=$?
mobile_library_deeplink '' >/dev/null 2>&1; dl_empty=$?
set -e
eq "$dl_bad" "1" "deep link rejects non-http URL"
eq "$dl_empty" "1" "deep link rejects empty URL"

# --- CLI usage contract ---------------------------------------------------
set +e
out="$(bash "$SKILL/scripts/run.sh" 2>&1)"; st=$?
bash "$SKILL/scripts/run.sh" no-such-command >/dev/null 2>&1; bst=$?
set -e
eq "$st" "2" "no-arg exit code"
case "$out" in *ios-install*android-fetch*android-install*) PASSED=$((PASSED + 1)) ;; *) fail "usage lists commands" ;; esac
case "$out" in *ios-cert*ios-connect*android-cert*android-connect*) PASSED=$((PASSED + 1)) ;; *) fail "usage lists cert and connect commands" ;; esac
eq "$bst" "2" "unknown command exit code"

printf '%s shell assertions passed: mobile-app helpers and CLI usage\n' "$PASSED"
