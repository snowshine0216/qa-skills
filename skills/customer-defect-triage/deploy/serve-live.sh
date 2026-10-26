#!/usr/bin/env bash
set -euo pipefail

die() {
  echo "serve-live: $*" >&2
  exit 1
}

[[ -n "${QA_SKILLS_HOME:-}" ]] || die "QA_SKILLS_HOME unset"

POINTER="${HOME}/Library/Application Support/com.qa-skills.customer-defect-triage.refresh/last-projection.path"
HOURS="${QA_SKILLS_HOME}/output/customer-defect-triage/runtime/hours"
CODE_ROOT="${QA_SKILLS_CODE_ROOT:-$QA_SKILLS_HOME}"
SERVE="${CODE_ROOT}/skills/customer-defect-triage/deploy/serve-live.mjs"

[[ -f "$POINTER" ]] || die "missing last-projection.path"
PROJ="$(tr -d '\n' < "$POINTER")"
[[ -n "$PROJ" ]] || die "empty last-projection.path"

case "$PROJ" in
  *..*) die "path escape" ;;
esac
[[ "$PROJ" == "${HOURS}/"* ]] || die "not under runtime/hours"
[[ "$PROJ" == */projection.json ]] || die "not projection.json"
[[ -f "$PROJ" ]] || die "projection missing"

resolved="$(realpath "$PROJ")" || die "realpath failed"
hours_real="$(realpath "$HOURS")" || die "hours realpath failed"
[[ "$resolved" == "${hours_real}/"* ]] || die "path escape"
[[ "$resolved" == */projection.json ]] || die "not projection.json"
PROJ="$resolved"

exec node "$SERVE" "$PROJ"
