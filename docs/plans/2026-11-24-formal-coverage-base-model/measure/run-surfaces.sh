#!/usr/bin/env bash
# D6 measurement (plan M1–M3): one unattended 10-minute Bombadil run per copied report, one after another.
# Usage: bash run-surfaces.sh <out-dir> <profile-root> M1=<reportId> [M2=<reportId> ...]
# The Phase 0 spec and login helper are reused unchanged. Credentials stay in ENV_FILE; nothing goes on argv.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
P0="$HERE/../../2026-11-23-formal-coverage-phase0/t02-bombadil"
SPEC_DIR="${SPEC_DIR:-$P0}"   # where spec.ts is; defaults to the Phase 0 spec
OUT="$1"; PROFILES="$2"; shift 2
ENV_FILE="${ENV_FILE:?set ENV_FILE to the main checkout .env}"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PROJECT=B7CA92F04B9FAE8D941C3E9B7E0CD754
LIB="$(grep -E '^QA_ENV_TEC_L_1183620_LIBRARY_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d '"')"
PORT=9333
for pair in "$@"; do
  M="${pair%%=*}"; ID="${pair#*=}"; URL="$LIB/app/$PROJECT/$ID"; DIR="$OUT/$M"; PROFILE="$PROFILES/bombadil-$M"
  mkdir -p "$DIR"; rm -rf "$PROFILE"
  echo "[$M] login $(date -u +%FT%TZ)"
  ENV_FILE="$ENV_FILE" CHROME="$CHROME" node "$P0/cdp-login.mjs" "$PORT" "$PROFILE" "$URL" > "$DIR/login.json" 2>&1
  cat "$DIR/login.json"
  echo "[$M] explore $(date -u +%FT%TZ)"
  (cd "$SPEC_DIR" && bombadil browser test-external --remote-debugger "http://127.0.0.1:$PORT" --time-limit=10m \
    --instrument-javascript inline --allow-url "$URL*" --output-path "$DIR/run.bin" "$URL" spec.ts) > "$DIR/run.log" 2>&1
  echo "[$M] exit $? $(date -u +%FT%TZ)"
  kill "$(cat "$PROFILE.pid")" 2>/dev/null; sleep 2; rm -rf "$PROFILE" "$PROFILE.pid"
  PORT=$((PORT + 1))
done
