#!/usr/bin/env bash
# tests/min-version-gate.sh — lib/freshness/minVersionGate.sh + every run.sh sources it.
# Run: bash tests/min-version-gate.sh
set -uo pipefail
PASS=0; FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GATE="$ROOT/lib/freshness/minVersionGate.sh"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT

gate() {  # gate <local VERSION> <local MIN_VERSION or -> [remote MIN or -] [env...]
  local d="$W/r$RANDOM"; mkdir -p "$d/home"
  echo "$1" > "$d/VERSION"
  [ "$2" = "-" ] || echo "$2" > "$d/MIN_VERSION"
  [ "${3:--}" = "-" ] || echo "$3" > "$d/home/remote-min-version"
  env QA_SKILLS_HOME="$d/home" "${@:4}" bash -c 'source "$1"; qa_skills_min_version_gate "$2"; echo "rc=$?"' _ "$GATE" "$d" 2>"$W/err"
}

echo "=== gate decisions ==="
[ "$(gate 1.21.0 - 1.20.0)" = "rc=0" ] && ok "newer than MIN passes" || nok "newer than MIN passes"
[ "$(gate 1.21.0 - 1.21.0)" = "rc=0" ] && ok "equal to MIN passes" || nok "equal to MIN passes"
[ "$(gate 1.21.0 - -)" = "rc=0" ] && ok "no recorded MIN_VERSION passes" || nok "missing MIN_VERSION passes"
[ "$(gate 1.9.0 - 1.10.0)" = "rc=3" ] && ok "1.9.0 < 1.10.0 blocks (numeric, not string)" || nok "numeric compare"
[ "$(gate 1.21 - 1.21.1)" = "rc=3" ] && ok "missing patch counts as 0" || nok "missing patch counts as 0"
gate 1.0.0 - 2.0.0 >/dev/null; grep -q "qa-skills update" "$W/err" && ok "block message names qa-skills update" || nok "block message"
[ "$(gate 1.0.0 - 2.0.0 QA_SKILLS_SKIP_MIN_VERSION=1)" = "rc=0" ] && ok "QA_SKILLS_SKIP_MIN_VERSION=1 bypasses" || nok "bypass"
[ "$(gate garbage - 2.0.0)" = "rc=0" ] && ok "unparseable VERSION never blocks" || nok "unparseable"
[ "$(gate 1.0.0 - - QA_SKILLS_MIN_VERSION=2.0.0)" = "rc=3" ] && ok "QA_SKILLS_MIN_VERSION env overrides the file" || nok "env override"

echo "=== upstream MIN_VERSION (recorded by qa-skills-update-check) ==="
[ "$(gate 1.21.0 1.21.0 1.22.0)" = "rc=3" ] && ok "stale install blocked by upstream MIN_VERSION" || nok "stale install blocked by upstream MIN"
[ "$(gate 1.22.0 1.22.0 1.22.0)" = "rc=0" ] && ok "upgraded install passes" || nok "upgraded install passes"
[ "$(gate 1.22.0 1.23.0 1.22.0)" = "rc=0" ] && ok "local MIN above local VERSION alone does not block (owner sets MIN <= VERSION)" || nok "local-only MIN"
[ "$(gate 1.21.0 - garbage)" = "rc=0" ] && ok "unparseable upstream MIN never blocks" || nok "unparseable upstream"

echo "=== end to end: update-check records upstream MIN_VERSION, gate blocks the stale clone ==="
UP="$W/up"; CL="$W/clone"; H="$W/e2e-home"
git init -q -b main "$UP"; echo 1.0.0 > "$UP/VERSION"; echo 1.0.0 > "$UP/MIN_VERSION"
git -C "$UP" add -A; git -C "$UP" -c user.name=t -c user.email=t@t commit -qm v1
git clone -q "$UP" "$CL"
echo 2.0.0 > "$UP/VERSION"; echo 2.0.0 > "$UP/MIN_VERSION"
git -C "$UP" -c user.name=t -c user.email=t@t commit -qam "breaking v2"
QA_SKILLS_HOME="$H" QA_SKILLS_INSTALL_ROOT="$CL" bash "$ROOT/bin/qa-skills-update-check" >/dev/null
rc=$(QA_SKILLS_HOME="$H" bash -c 'source "$1"; qa_skills_min_version_gate "$2"; echo $?' _ "$GATE" "$CL" 2>/dev/null)
[ "$rc" = "3" ] && ok "stale clone (1.0.0) blocked after upstream raised MIN_VERSION to 2.0.0" || nok "e2e block (rc=$rc)"
git -C "$CL" pull -q --ff-only
rc=$(QA_SKILLS_HOME="$H" bash -c 'source "$1"; qa_skills_min_version_gate "$2"; echo $?' _ "$GATE" "$CL" 2>/dev/null)
[ "$rc" = "0" ] && ok "after qa-skills update (pull) the clone runs again" || nok "e2e unblock (rc=$rc)"

echo "=== coverage: every skill run.sh calls the gate ==="
for f in "$ROOT"/skills/*/scripts/run.sh; do
  grep -q 'qa_skills_min_version_gate' "$f" || nok "$(basename "$(dirname "$(dirname "$f")")") run.sh does not call the gate"
done
[ "$FAIL" -eq 0 ] && ok "all $(ls "$ROOT"/skills/*/scripts/run.sh | wc -l | tr -d ' ') run.sh call the gate"

echo "=== live: a run.sh blocks before doing work ==="
out="$(QA_SKILLS_MIN_VERSION=999.0.0 bash "$ROOT/skills/rca/scripts/run.sh" --help 2>&1)"; rc=$?
[ "$rc" = "3" ] && echo "$out" | grep -q "MIN_VERSION" && ok "rca run.sh exits 3 below MIN_VERSION" || nok "rca run.sh exits 3 (rc=$rc)"
out="$(QA_SKILLS_MIN_VERSION=0.0.1 bash "$ROOT/skills/rca/scripts/run.sh" --help 2>&1)"; rc=$?
[ "$rc" != "3" ] && ok "rca run.sh runs normally above MIN_VERSION (rc=$rc)" || nok "rca run.sh above MIN"

echo ""; echo "Results: $PASS passed, $FAIL failed"; [ "$FAIL" -eq 0 ]
