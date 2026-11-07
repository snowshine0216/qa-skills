#!/usr/bin/env bash
# Pure helpers for the mobile-app skill: no I/O beyond stdin/stdout.
# Bash 3.2 compatible (macOS /bin/bash).

# <root>/output/mobile-builds/<platform>/<branch>/<stamp>
mobile_build_dir() {
  printf '%s/output/mobile-builds/%s/%s/%s\n' "$1" "$2" "$3" "$4"
}

# Epoch seconds -> YYYYMMDD-HHMM in the caller's TZ.
mobile_stamp_from_epoch() {
  date -r "$1" +%Y%m%d-%H%M
}

# Path of a Library iOS build inside smb://10.197.82.157/Automation/TestSuites
# (same layout as mstr-tech/iOS-Automation GetBuild.sh, BuildType=Library).
mobile_ios_share_subpath() {
  printf 'Github/UItesting_Build/Library/%s/MicroStrategy.zip\n' "$1"
}

# Branch names become path segments: letters, digits, '_', '-', '.' only, no '..'.
mobile_valid_branch() {
  case "$1" in
    '' | *..* | */*) return 1 ;;
  esac
  printf '%s' "$1" | grep -Eq '^[A-Za-z0-9_.-]+$'
}

# stdin: `aapt2 dump badging` -> "<package> <versionName> <versionCode> <abis|->"
mobile_parse_badging() {
  awk '
    /^package:/ {
      match($0, /name='"'"'[^'"'"']*'"'"'/);        pkg = substr($0, RSTART + 6, RLENGTH - 7)
      match($0, /versionName='"'"'[^'"'"']*'"'"'/); vn  = substr($0, RSTART + 13, RLENGTH - 14)
      match($0, /versionCode='"'"'[^'"'"']*'"'"'/); vc  = substr($0, RSTART + 13, RLENGTH - 14)
    }
    /^native-code:/ {
      line = $0; sub(/^native-code: */, "", line); gsub(/'"'"'/, "", line); gsub(/ +/, ",", line); abis = line
    }
    END { if (pkg != "") printf "%s %s %s %s\n", pkg, vn, vc, (abis == "" ? "-" : abis) }
  '
}

# stdin: `adb shell dumpsys package <pkg>` -> "<versionName> <versionCode>" (empty if absent)
mobile_parse_dumpsys_version() {
  awk '
    /versionCode=/ && vc == "" { match($0, /versionCode=[0-9]+/); vc = substr($0, RSTART + 12, RLENGTH - 12) }
    /versionName=/ && vn == "" { match($0, /versionName=[^ ]+/);  vn = substr($0, RSTART + 12, RLENGTH - 12) }
    END { if (vn != "" || vc != "") printf "%s %s\n", vn, vc }
  '
}

# stdin: `xcrun simctl listapps <udid>`; $1 bundle id -> "<short> <build>" (empty if absent)
mobile_parse_listapps_version() {
  awk -v id="\"$1\"" '
    index($0, id " =") { inside = 1; next }
    inside && /CFBundleShortVersionString/ { s = $0; gsub(/.*= *"|";.*/, "", s) }
    inside && /CFBundleVersion =/          { b = $0; gsub(/.*= *"|";.*/, "", b) }
    inside && /^    };/ { inside = 0 }
    END { if (s != "" || b != "") printf "%s %s\n", s, b }
  '
}
