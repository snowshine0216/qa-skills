#!/usr/bin/env bash
# T3.2 Bombadil run (adapted from r6-pbt/run.sh): log a headless Chrome in to the report editor's direct /edit URL,
# then let Bombadil explore a run copy of the spec in <out-dir>/spec (config.ts switches set per MODE).
#   MODE=report (default): the report-mode application APP; the counted run.
#   MODE=grid: the default application (no /app/config/<app>), ABLE_TO_FAIL on: INV_GONE_STAYS_GONE and
#              INV_RFR_RESETS_UNDO must break (T3.2 acceptance: within 90 s).
# Usage: bash run.sh <out-dir> <profile-root> <reportId> [time-limit, default 10m]
# Env: ENV_FILE (default: the primary checkout .env; the only source of credentials), USER_VAR and PASS_VAR (required: the NAMES of the
#      account variables in ENV_FILE), APP (32-hex app id, report mode), LIB_VAR (name of the Library URL variable,
#      default QA_ENV_TEC_L_1183620_LIBRARY_URL), PROJECT (default MicroStrategy Tutorial), CLOSE_DONT_SAVE (0|1),
#      CHROME, PORT (default 9343), BOMBADIL, DRY_RUN=1 (check inputs, print the URLs, make the run copy; no login,
#      no browser), MODEL_OBS (0|1, the modelObs snapshot for T3.4), FOCUS (comma list of catalog actions), NEW (0|1:
#      <reportId> is the Blank Report template, start on a new report: F7). Nothing secret goes on argv or output.
#      FOCUS also takes the round-2 network seams failTemplateUpdate and slowTemplateUpdate (net.ts).
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# The spec modules live in the qa-test-explore skill's report-editor profile (moved there in X4).
SPEC_DIR="$(cd "$HERE/../../../../skills/qa-test-explore/profiles/report-editor/spec" && pwd)"
. "$SPEC_DIR/variant.sh"
die() { echo "[t32] $1" >&2; exit 2; }
[ $# -ge 3 ] || die "Usage: bash run.sh <out-dir> <profile-root> <reportId> [time-limit]"
OUT="$1"; PROFILES="$2"; ID="$3"; LIMIT="${4:-10m}"
MODE="${MODE:-report}"; PROJECT="${PROJECT:-B7CA92F04B9FAE8D941C3E9B7E0CD754}"; PORT="${PORT:-9343}"
LIB_VAR="${LIB_VAR:-QA_ENV_TEC_L_1183620_LIBRARY_URL}"
ENV_FILE="${ENV_FILE:-}"; USER_VAR="${USER_VAR:-}"; PASS_VAR="${PASS_VAR:-}"; APP="${APP:-}"
# A linked worktree has no .env: default to the primary checkout's (lib/run-trace/mainRoot.sh).
if [ -z "$ENV_FILE" ]; then
  # shellcheck disable=SC1091
  source "$HERE/../../../../lib/run-trace/mainRoot.sh"
  ENV_FILE="$(qa_skills_main_repo_root "$HERE" 2>/dev/null)/.env"
fi
hex32() { [[ "$1" =~ ^[0-9A-Fa-f]{32}$ ]]; }
varname() { [[ "$1" =~ ^[A-Z0-9_]+$ ]]; }
inenv() { grep -qE "^$1=." "$ENV_FILE"; }

[ -f "$ENV_FILE" ] || die "set ENV_FILE to the main checkout .env"
for v in USER_VAR PASS_VAR LIB_VAR; do varname "${!v}" || die "$v must name a variable in ENV_FILE (A-Z, 0-9, _)"; done
for v in "$USER_VAR" "$PASS_VAR" "$LIB_VAR"; do inenv "$v" || die "ENV_FILE has no value for $v"; done
hex32 "$ID" || die "reportId must be a 32-hex object id"
hex32 "$PROJECT" || die "PROJECT must be a 32-hex project id"
case "$MODE" in
  report) hex32 "$APP" || die "MODE=report needs APP, the report-mode application's 32-hex id" ; ATF=false ;;
  grid) ATF=true ;;
  *) die "MODE must be report or grid" ;;
esac
case "${CLOSE_DONT_SAVE:-0}" in 0) CDS=false ;; 1) CDS=true ;; *) die "CLOSE_DONT_SAVE must be 0 or 1" ;; esac
case "${MODEL_OBS:-0}" in 0) MOBS=false ;; 1) MOBS=true ;; *) die "MODEL_OBS must be 0 or 1" ;; esac
case "${NEW:-0}" in 0 | 1) ;; *) die "NEW must be 0 or 1" ;; esac
# FOCUS: catalog action names with a generator (spec.ts FOCUS_GROUPS).
FOCUS="${FOCUS:-}"
FOCUS_NAMES=" chipX undoRedo addBack removeAll closeDontSave dragOut rapidBurst pauseResume failTemplateUpdate slowTemplateUpdate "
if [ -n "$FOCUS" ]; then
  IFS=',' read -r -a FOCUS_LIST <<<"$FOCUS"
  for f in "${FOCUS_LIST[@]}"; do
    [[ "$FOCUS_NAMES" == *" $f "* ]] || die "FOCUS: '$f' has no generator (known:$FOCUS_NAMES)"
  done
fi
[[ "$PORT" =~ ^[0-9]+$ ]] || die "PORT must be a number"
# An orphan Chrome from an earlier run held 9343 through runs r1-r6 (2026-11-25): login and Bombadil then drive it.
if (exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null; then die "port $PORT is in use (an orphan Chrome?): stop it first"; fi

LIB="$(grep -E "^${LIB_VAR}=" "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '"')"; LIB="${LIB%/}"
[[ "$LIB" =~ ^https?:// ]] || die "$LIB_VAR is not an http(s) URL"
if [ "$MODE" = report ]; then URL="$LIB/app/config/$APP/$PROJECT/$ID"; else URL="$LIB/app/$PROJECT/$ID"; fi
# NEW=1 (fixture F7): <reportId> is the Blank Report template; the run starts on a never-saved new report.
if [ "${NEW:-0}" = 1 ]; then START="$URL/edit?isNew=true"; else START="$URL/K53--K46/edit"; fi
echo "mode: $MODE  able-to-fail: $ATF  close-dont-save: $CDS  model-obs: $MOBS  focus: ${FOCUS:-all}  limit: $LIMIT"
echo "start: $START"
echo "allow-url: $URL*"
# CLOSE_DONT_SAVE after a direct /edit start: Don't Save lands on the Library home ($LIB/app, round-2 probe). The
# exact path joins the boundary (no wildcard: nothing else in the Library), and the spec offers only Back there.
ALLOW_ARGS=(--allow-url "$URL*")
if [ "$CDS" = true ]; then ALLOW_ARGS+=(--allow-url "$LIB/app"); echo "allow-url: $LIB/app"; fi
mkdir -p "$OUT" || die "cannot create $OUT"
# cdp-login.mjs writes <profile-root>/bombadil-t32.pid after it starts Chrome: without the folder the write fails and
# Chrome is orphaned (X9 attempt 1, port 9343).
mkdir -p "$PROFILES" || die "cannot create $PROFILES"
make_run_copy "$SPEC_DIR" "$OUT/spec" "$ATF" "$CDS" "$MOBS" "$FOCUS" || die "could not make the run copy"
[ "${DRY_RUN:-0}" = 1 ] && exit 0

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
BOMBADIL="${BOMBADIL:-bombadil}"
PROFILE="$PROFILES/bombadil-t32"; rm -rf "$PROFILE"
# Stops the Chrome cdp-login.mjs started: by its pid file, and by its --user-data-dir in any case (the pid file can be
# missing when its write failed), then removes the profile.
stop_chrome() {
  [ -f "$PROFILE.pid" ] && kill "$(cat "$PROFILE.pid")" 2>/dev/null
  pkill -f -- "--user-data-dir=$PROFILE( |\$)" 2>/dev/null
  sleep 2; rm -rf "$PROFILE" "$PROFILE.pid"
}
echo "[t32] login $(date -u +%FT%TZ)"
ENV_FILE="$ENV_FILE" USER_VAR="$USER_VAR" PASS_VAR="$PASS_VAR" CHROME="$CHROME" \
  node "$HERE/cdp-login.mjs" "$PORT" "$PROFILE" "$START" > "$OUT/login.json" 2>&1
cat "$OUT/login.json"
if ! grep -q '"editor":true' "$OUT/login.json"; then
  echo "[t32] the editor did not load after login: no exploration"
  stop_chrome; exit 1
fi
echo "[t32] explore $(date -u +%FT%TZ)"
(cd "$OUT/spec" && "$BOMBADIL" browser test-external --remote-debugger "http://127.0.0.1:$PORT" --time-limit="$LIMIT" \
  --instrument-javascript inline "${ALLOW_ARGS[@]}" --output-path "$OUT/run.bin" "$START" spec.ts) > "$OUT/run.log" 2>&1
echo "[t32] exit $? $(date -u +%FT%TZ)"
stop_chrome
