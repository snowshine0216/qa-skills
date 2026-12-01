#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="${BASH_SOURCE[0]%/*}"
if [[ "${SCRIPT_DIR}" == "${BASH_SOURCE[0]}" ]]; then
  SCRIPT_DIR='.'
fi
SCRIPT_DIR="$(cd "${SCRIPT_DIR}" && pwd)"
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3

usage() {
  cat <<'USAGE'
customer-defect-analysis

Gated review of one customer Jira issue: enhancement review or defect investigation, then approve before publish.

Usage:
  bash skills/customer-defect-analysis/scripts/run.sh --help
  bash skills/customer-defect-analysis/scripts/run.sh init <ISSUE_KEY>
  bash skills/customer-defect-analysis/scripts/run.sh publish \
    --issue <ISSUE_KEY> --findings <path> [--causation <path>] \
    --file <path> [--file <path> ...]

init creates ticket/attachments, analysis/network, analysis/console, and a fact-free
Jira-comment scaffold. Review every Jira attachment in the ledger, then record either
artifact-only (configuration/mobile) or reproduce-and-diagnose in intake-decision.json.
BI customer Stories retain Story/enhancement identity and supplied Scope Verdict;
use artifact-only enhancement review without automatically starting defect RCA.
The default in-house environment is tec-l-1183620. Query object inventory before create
or import. After confirmed reproduction, capture network and console evidence, determine
failureLayer, then use diagnosing-bugs in diagnosis-only mode. Record a recommended team.
Write analysis/repro.md when reproducing. Draft analysis/jira-comment.md from
analysis/causation.json, then approve before publish.
Publish requires the causal ledger and preflights both artifacts.
USAGE
}

is_issue_key() {
  [[ "${1:-}" =~ ^[A-Z][A-Z0-9]+-[0-9]+$ ]]
}

init_workspace() {
  local key="${1:-}"
  if ! is_issue_key "${key}"; then
    echo "Issue key must look like ABC-123, got: ${key:-<empty>}" >&2
    usage >&2
    return 1
  fi
  local repo_root output_root workspace template draft artifact new_workspace=0 v2_workspace=0 init_marker init_intent
  local code_root
  code_root="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
  # shellcheck source=/dev/null
  source "${code_root}/lib/run-trace/mainRoot.sh"
  repo_root="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}"
  output_root="${CDA_OUTPUT_ROOT:-${repo_root}/output/customer-defect-analysis}"
  workspace="${output_root}/${key}"
  init_intent="${output_root}/.${key}.cda-v2-init"
  if [[ ! -e "${workspace}" ]]; then
    mkdir -p "${output_root}"
    if [[ ! -e "${init_intent}" ]]; then
      printf '2\n' > "${init_intent}"
    fi
    new_workspace=1
  fi
  template="${SCRIPT_DIR}/../templates/jira-comment-draft.md"
  draft="${workspace}/analysis/jira-comment.md"
  init_marker="${workspace}/analysis/.cda-v2-init"
  mkdir -p \
    "${workspace}/customer-env" \
    "${workspace}/inhouse" \
    "${workspace}/ticket/attachments" \
    "${workspace}/ticket/related" \
    "${workspace}/ticket/related-objects" \
    "${workspace}/analysis" \
    "${workspace}/analysis/network" \
    "${workspace}/analysis/console" \
    "${workspace}/jira-upload"
  if [[ "${new_workspace}" -eq 1 || -e "${init_intent}" ]]; then
    printf '2\n' > "${init_marker}"
    rm -f "${init_intent}"
    v2_workspace=1
  elif [[ -e "${init_marker}" || -e "${workspace}/analysis/workflow-schema.json" \
    || -e "${workspace}/analysis/intake-decision.json" || -e "${workspace}/analysis/attachment-review.json" \
    || -e "${workspace}/analysis/team-routing.json" || -e "${workspace}/analysis/object-selection.json" \
    || -e "${workspace}/analysis/runtime-evidence.json" || -e "${workspace}/analysis/repro-status.json" \
    || -e "${workspace}/analysis/failure-layer.json" ]]; then
    v2_workspace=1
  fi
  if [[ ! -e "${draft}" ]]; then
    cp "${template}" "${draft}"
  fi
  if [[ "${v2_workspace}" -eq 1 ]]; then
    for artifact in attachment-review.json intake-decision.json team-routing.json object-selection.json runtime-evidence.json repro-status.json workflow-schema.json failure-layer.json complaint-contract.json evidence-layers.json reproduction-equivalence.json complaint-lock.json; do
      if [[ ! -e "${workspace}/analysis/${artifact}" ]]; then
        cp "${SCRIPT_DIR}/../templates/${artifact}" "${workspace}/analysis/${artifact}"
      fi
    done
    if [[ ! -e "${workspace}/analysis/causation.json" ]]; then
      cp "${SCRIPT_DIR}/../templates/causation.v2.json" "${workspace}/analysis/causation.json"
    fi
  fi
  printf '%s\n' "${workspace}"
}

cmd="${1:-}"
case "${cmd}" in
  '')
    usage >&2
    exit 1
    ;;
  -h|--help|help)
    usage
    exit 0
    ;;
  init)
    shift
    init_workspace "${1:-}"
    ;;
  publish)
    shift
    exec bash "${SCRIPT_DIR}/lib/publish/attach-and-comment.sh" "$@"
    ;;
  *)
    echo "Unknown command: ${cmd}" >&2
    usage >&2
    exit 1
    ;;
esac
