#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="${BASH_SOURCE[0]%/*}"
if [[ "${SCRIPT_DIR}" == "${BASH_SOURCE[0]}" ]]; then
  SCRIPT_DIR='.'
fi
SCRIPT_DIR="$(cd "${SCRIPT_DIR}" && pwd)"

usage() {
  cat <<'USAGE'
customer-defect-analysis

Gated investigation of one customer Jira defect: repro, inspect, draft, then approve before publish.

Usage:
  bash skills/customer-defect-analysis/scripts/run.sh --help
  bash skills/customer-defect-analysis/scripts/run.sh init <ISSUE_KEY>
  bash skills/customer-defect-analysis/scripts/run.sh publish \
    --issue <ISSUE_KEY> --findings <path> [--causation <path>] \
    --file <path> [--file <path> ...]

init creates analysis/network. Confirm repro in analysis/repro.md.
Draft analysis/jira-comment.md from analysis/causation.json, then wait for explicit
approve before publish. Publish requires the causal ledger and preflights both artifacts.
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
  local repo_root output_root workspace
  local code_root
  code_root="$(cd "${SCRIPT_DIR}/../../.." && pwd)"
  # shellcheck source=/dev/null
  source "${code_root}/lib/run-trace/mainRoot.sh"
  repo_root="${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "${SCRIPT_DIR}")}"
  output_root="${CDA_OUTPUT_ROOT:-${repo_root}/output/customer-defect-analysis}"
  workspace="${output_root}/${key}"
  mkdir -p \
    "${workspace}/customer-env" \
    "${workspace}/inhouse" \
    "${workspace}/analysis" \
    "${workspace}/analysis/network" \
    "${workspace}/jira-upload"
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
