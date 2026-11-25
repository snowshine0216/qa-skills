#!/usr/bin/env bash
# R6 pilot Bombadil run (SPEC-r6-pilot item 5): one unattended run on the BCIN-6386 copy, entered through the
# report-mode application's direct editor URL. On 11.7.0100 a full load of /edit applies the app setting (checked
# 2026-11-25; on 11.6.1200 it did not). The boundary is the copy's consumption URL prefix, so Close -> Edit stays inside.
# Login lands straight on /edit: test-external attaches to the page as it is and does not navigate to the origin
# (a login on the consumption URL left the 03:07 attempt in consumption). The "Resource not found" first loads at
# 02:42-02:55 were the deleted application, not this path.
# Usage: bash run.sh <out-dir> <profile-root> <reportId> [time-limit, default 10m]
# Credentials stay in ENV_FILE (cdp-login.mjs logs in before Bombadil attaches); nothing goes on argv.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
P0="$HERE/../../2026-11-23-formal-coverage-phase0/t02-bombadil"
OUT="$1"; PROFILES="$2"; ID="$3"; LIMIT="${4:-10m}"
ENV_FILE="${ENV_FILE:?set ENV_FILE to the main checkout .env}"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PROJECT=B7CA92F04B9FAE8D941C3E9B7E0CD754
# APP_R6PILOT_BCIN6386_ReportMode (Remove Objects = Remove from the report), created for this run on 2026-11-25 after
# every custom application on the host, APP_BCIN6386_ReportMode included, was deleted at about 02:41 UTC.
APP="${APP:-B350FA19BC4A4D14AFB31FD7DDCBBB78}"
LIB="$(grep -E '^QA_ENV_TEC_L_1183620_LIBRARY_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '"')"
LIB="${LIB%/}"
URL="$LIB/app/config/$APP/$PROJECT/$ID"; START="$URL/K53--K46/edit"; PROFILE="$PROFILES/bombadil-r6"; PORT=9343
mkdir -p "$OUT"; rm -rf "$PROFILE"
echo "[r6] login $(date -u +%FT%TZ)"
ENV_FILE="$ENV_FILE" CHROME="$CHROME" node "$P0/cdp-login.mjs" "$PORT" "$PROFILE" "$START" > "$OUT/login.json" 2>&1
cat "$OUT/login.json"
echo "[r6] explore $(date -u +%FT%TZ)"
(cd "$HERE" && bombadil browser test-external --remote-debugger "http://127.0.0.1:$PORT" --time-limit="$LIMIT" \
  --instrument-javascript inline --allow-url "$URL*" --output-path "$OUT/run.bin" "$START" spec.ts) > "$OUT/run.log" 2>&1
echo "[r6] exit $? $(date -u +%FT%TZ)"
kill "$(cat "$PROFILE.pid")" 2>/dev/null; sleep 2; rm -rf "$PROFILE" "$PROFILE.pid"
