#!/usr/bin/env bash
# scripts/release-notes.sh — print one version's section of CHANGELOG.md.
#
# Usage: scripts/release-notes.sh <version|vVersion> [changelog]   (default: CHANGELOG.md)
#
# Reads both heading styles this changelog has used:
#   ## v2.0.0 — 2026-12-01      (current)
#   ## [0.2.18] - 2026-03-29    (older releases)
# Prints the lines between that heading and the next "## " heading, with
# surrounding blank lines trimmed. The version is compared as a literal string,
# so "1.2" never matches "1.21.0" and dots are not wildcards. When the version
# has no section it prints a one-line placeholder. Exit 0, or 2 on bad usage.
set -euo pipefail

[ $# -ge 1 ] || { echo "usage: $0 <version> [changelog]" >&2; exit 2; }
VERSION="${1#v}"
CHANGELOG="${2:-CHANGELOG.md}"

body="$(awk -v ver="$VERSION" '
  function heading_version(line,   v) {
    v = line
    sub(/^## +/, "", v)
    if (substr(v, 1, 1) == "[") { v = substr(v, 2); sub(/\].*$/, "", v); return v }
    sub(/^v/, "", v); sub(/[ \t].*$/, "", v)
    return v
  }
  /^## / {
    if (found) exit
    if (heading_version($0) == ver) { found = 1 }
    next
  }
  found { print }
' "$CHANGELOG" | sed -e '/./,$!d' | sed -e ':a' -e '/^\n*$/{$d;N;ba' -e '}')"

if [ -z "$body" ]; then
  body="Version ${VERSION} — see CHANGELOG.md for details."
fi
printf '%s\n' "$body"
