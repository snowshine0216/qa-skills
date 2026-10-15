#!/usr/bin/env bash
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_SH="${ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

# 1. --refine with no key errors non-zero
if bash "${RUN_SH}" --refine >/dev/null 2>&1; then fail "--refine with no key should exit non-zero"; fi
# 2. usage documents the verb
bash "${RUN_SH}" --help 2>&1 | grep -q -- '--refine' || fail "usage missing --refine"

# Finding 1 (fix round 1): `out=$(node ... 2>&1); rc=$?` under `set -Eeuo pipefail` trips
# errexit on the ASSIGNMENT itself when node exits non-zero — bash never reaches `rc=$?`
# or the `printf`, so HALT_REFINE_PARSE / REFINE_DISPOSITIONS_INVALID / REFINE_APPLY_* all
# exit non-zero with ZERO captured output. Both cases below pin that diagnostics are
# actually printed before the non-zero exit.

# 3. broken-indent baseline -> exit 4, HALT_REFINE_PARSE text must be in the captured output
RUN_DIR_3="$(mktemp -d)"
trap 'rm -rf "${RUN_DIR_3}"' EXIT
printf 'Plan\n- Cat\n  - Sub (3-space, broken)\n        - <P1> t\n' > "${RUN_DIR_3}/qa_plan_final.md"
set +e
out3="$(FQPO_RUN_DIR="${RUN_DIR_3}" bash "${RUN_SH}" --refine BCIN-9999 2>&1)"
rc3=$?
set -e
[[ "${rc3}" -eq 4 ]] || fail "broken-indent baseline should exit 4, got ${rc3}"
printf '%s\n' "${out3}" | grep -q 'HALT_REFINE_PARSE' || fail "HALT_REFINE_PARSE marker missing from captured output (got: '${out3}')"
rm -rf "${RUN_DIR_3}"
trap - EXIT

# 4. malformed refine_dispositions.json (bad disposition vocabulary) -> non-zero exit,
#    REFINE_DISPOSITIONS_INVALID text must be in the captured output
RUN_DIR_4="$(mktemp -d)"
trap 'rm -rf "${RUN_DIR_4}"' EXIT
mkdir -p "${RUN_DIR_4}/context" "${RUN_DIR_4}/clarification" "${RUN_DIR_4}/parity-map"
printf '[]\n' > "${RUN_DIR_4}/clarification/candidate_claims.json"
printf '{"sources":[],"obligations":[]}\n' > "${RUN_DIR_4}/context/spine_source_candidates_jira.json"
printf 'Plan\n- Cat\n    - Sub\n        - <P1> Existing scenario A\n            - step one\n' > "${RUN_DIR_4}/qa_plan_final.md"
printf '# Jira Issue\n\nsummary\n' > "${RUN_DIR_4}/context/jira_issue_BCIN-9998.md"
printf '{"dispositions":[{"scenario_title":"<P1> Existing scenario A","disposition":"bogus-verb","reason":"x"}]}' > "${RUN_DIR_4}/refine_dispositions.json"
set +e
out4="$(FQPO_RUN_DIR="${RUN_DIR_4}" FQPO_PARITY_MAP_DIR="${RUN_DIR_4}/parity-map" FQPO_FEATURE_TYPE=net-new bash "${RUN_SH}" --refine BCIN-9998 2>&1)"
rc4=$?
set -e
[[ "${rc4}" -ne 0 ]] || fail "malformed dispositions should exit non-zero"
printf '%s\n' "${out4}" | grep -q 'REFINE_DISPOSITIONS_INVALID' || fail "REFINE_DISPOSITIONS_INVALID marker missing from captured output (got: '${out4}')"
rm -rf "${RUN_DIR_4}"
trap - EXIT

printf 'PASS: qpo_refine\n'
