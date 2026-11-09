#!/usr/bin/env bash
# android-fetch: copy the official Library APK for a branch from the Android hub share.
# Sourced by android.sh (needs env.sh helpers, BUILDS_ROOT, REPO_ROOT, aapt2_bin).

ANDROID_SMB_SHARE="Hub"
ANDROID_APK_NAME="MicroStrategy-release.apk"

latest_apk() { printf '%s/android/%s/latest/%s\n' "$BUILDS_ROOT" "$1" "$ANDROID_APK_NAME"; }

mount_android_share() { # $1 mount point
  [ -n "${QA_ANDROID_BUILD_SMB_HOST:-}" ] && [ -n "${QA_ANDROID_BUILD_SMB_USER:-}" ] \
    && [ -n "${QA_ANDROID_BUILD_SMB_PASS:-}" ] \
    || die "QA_ANDROID_BUILD_SMB_HOST / _USER / _PASS missing from .env"
  mount_smbfs -o rdonly -N "//${QA_ANDROID_BUILD_SMB_USER}:${QA_ANDROID_BUILD_SMB_PASS}@${QA_ANDROID_BUILD_SMB_HOST}/${ANDROID_SMB_SHARE}" \
    "$1" 2>/dev/null \
    || die "could not mount smb://${QA_ANDROID_BUILD_SMB_HOST}/${ANDROID_SMB_SHARE} (VPN? credentials?)"
}

copy_apk() { # $1 share dir, $2 dest dir, $3 force
  local size_src size_dst
  size_src="$(stat -f %z "$1/$ANDROID_APK_NAME")"
  size_dst="$(stat -f %z "$2/$ANDROID_APK_NAME" 2>/dev/null || echo 0)"
  if [ "$size_src" = "$size_dst" ] && [ "$3" != 1 ]; then
    info "already have $(basename "$2") (same size); skipping copy"; return 0
  fi
  mkdir -p "$2"
  info "copying $(( size_src / 1048576 )) MB to $2 ..."
  cp "$1/$ANDROID_APK_NAME" "$1/CurrentVersion.txt" "$2/"
}

# A truncated or wrong file is what CI reports as INSTALL_PARSE_FAILED_NOT_APK; catch it here.
verify_apk() { # $1 apk -> badging summary
  local aapt meta
  aapt="$(aapt2_bin)"; [ -n "$aapt" ] || die "aapt2 not found (run android-setup)"
  meta="$("$aapt" dump badging "$1" 2>/dev/null | mobile_parse_badging)"
  [ -n "$meta" ] || die "$1 is not a readable APK (broken build on the share?)"
  printf '%s\n' "$meta"
}

android_fetch() {
  local branch=m2021 force=0 mnt src version dest meta
  while [ $# -gt 0 ]; do
    case "$1" in
      --branch) branch="$2"; shift 2 ;;
      --force) force=1; shift ;;
      *) die "android-fetch: unknown option $1" ;;
    esac
  done
  mobile_valid_branch "$branch" || die "invalid branch: $branch"
  mnt="$(mktemp -d)"
  trap 'umount "'"$mnt"'" 2>/dev/null; rmdir "'"$mnt"'" 2>/dev/null' EXIT
  mount_android_share "$mnt"
  src="$mnt/$(mobile_android_share_subdir "$branch")"
  [ -f "$src/$ANDROID_APK_NAME" ] || die "no $ANDROID_APK_NAME under smb://${QA_ANDROID_BUILD_SMB_HOST}/${ANDROID_SMB_SHARE}/$(mobile_android_share_subdir "$branch")"
  version="$(mobile_parse_current_version < "$src/CurrentVersion.txt" 2>/dev/null || true)"
  [ -n "$version" ] || version="$(mobile_stamp_from_epoch "$(stat -f %m "$src/$ANDROID_APK_NAME")")"
  dest="$(mobile_build_dir "$REPO_ROOT" android "$branch" "$version")"
  copy_apk "$src" "$dest" "$force"
  umount "$mnt"
  meta="$(verify_apk "$dest/$ANDROID_APK_NAME")"
  ln -sfn "$dest" "$BUILDS_ROOT/android/$branch/latest"
  printf 'APK_PATH=%s\nPACKAGE=%s\nVERSION=%s (%s)\nABIS=%s\n' "$dest/$ANDROID_APK_NAME" \
    "$(printf '%s' "$meta" | awk '{print $1}')" "$(printf '%s' "$meta" | awk '{print $2}')" \
    "$(printf '%s' "$meta" | awk '{print $3}')" "$(printf '%s' "$meta" | awk '{print $4}')"
}
