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

Hands-on investigation of one customer Jira defect.

Usage:
  bash skills/customer-defect-analysis/scripts/run.sh --help
  bash skills/customer-defect-analysis/scripts/run.sh init <ISSUE_KEY>
  bash skills/customer-defect-analysis/scripts/run.sh publish \
    --issue <ISSUE_KEY> --findings <path> --file <path> [--file <path> ...]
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
  repo_root="$(git -C "${SCRIPT_DIR}" rev-parse --show-toplevel)"
  output_root="${CDA_OUTPUT_ROOT:-${repo_root}/output/customer-defect-analysis}"
  workspace="${output_root}/${key}"
  mkdir -p \
    "${workspace}/customer-env" \
    "${workspace}/inhouse" \
    "${workspace}/analysis" \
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
