#!/usr/bin/env bash
set -euo pipefail

PUBLISH_DIR="${BASH_SOURCE[0]%/*}"
if [[ "${PUBLISH_DIR}" == "${BASH_SOURCE[0]}" ]]; then
  PUBLISH_DIR='.'
fi
PUBLISH_DIR="$(cd "${PUBLISH_DIR}" && pwd)"
REPO_ROOT="$(git -C "${PUBLISH_DIR}" rev-parse --show-toplevel)"
WIKI_JS="${PUBLISH_DIR}/wiki-comment.mjs"
ATTACH_JS="${PUBLISH_DIR}/attach-comment.mjs"
CAUSATION_PREFLIGHT_JS="${PUBLISH_DIR}/causation-preflight.mjs"

# shellcheck source=../../../../../jira-cli/scripts/lib/jira-env.sh
source "${REPO_ROOT}/skills/jira-cli/scripts/lib/jira-env.sh"
# shellcheck source=../../../../../jira-cli/scripts/lib/jira-rest.sh
source "${REPO_ROOT}/skills/jira-cli/scripts/lib/jira-rest.sh"

usage() {
  cat <<'USAGE'
Usage:
  bash skills/customer-defect-analysis/scripts/lib/publish/attach-and-comment.sh \
    --issue <ISSUE_KEY> --findings <path> [--file <path> ...] [--dry-run]
    [--causation <path>] defaults to causation.json beside --findings
USAGE
}

ISSUE=""
FINDINGS=""
CAUSATION=""
TITLE=""
DRY_RUN=0
FILES=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --issue)
      ISSUE="${2:-}"
      shift 2
      ;;
    --findings)
      FINDINGS="${2:-}"
      shift 2
      ;;
    --causation)
      CAUSATION="${2:-}"
      shift 2
      ;;
    --file)
      FILES+=("${2:-}")
      shift 2
      ;;
    --title)
      TITLE="${2:-}"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ -z "${ISSUE}" || -z "${FINDINGS}" ]]; then
  usage >&2
  exit 1
fi

if [[ ! "${ISSUE}" =~ ^[A-Z][A-Z0-9]+-[0-9]+$ ]]; then
  echo "Issue key must look like ABC-123, got: ${ISSUE}" >&2
  exit 1
fi

if [[ ! -f "${FINDINGS}" ]]; then
  echo "Findings file not found: ${FINDINGS}" >&2
  exit 1
fi

# shellcheck source=../../../../../lib/bash/nodeRuntime.sh
source "${REPO_ROOT}/lib/bash/nodeRuntime.sh"
load_node_runtime || exit 2

if [[ -z "${CAUSATION}" ]]; then
  CAUSATION="$(dirname "${FINDINGS}")/causation.json"
fi
if [[ ! -f "${CAUSATION}" ]]; then
  echo "Causation ledger not found: ${CAUSATION}" >&2
  exit 1
fi

validated_findings_snapshot=""
wiki_file=""
payload_file=""
comment_body=""
cleanup_publish_temps() {
  rm -f \
    "${validated_findings_snapshot}" \
    "${wiki_file}" \
    "${payload_file}" \
    "${comment_body}"
}
trap cleanup_publish_temps EXIT
validated_findings_snapshot="$(mktemp "${TMPDIR:-/tmp}/cda-validated-findings.XXXXXX")"
chmod 600 "${validated_findings_snapshot}"
preflight_args=("${FINDINGS}" "${CAUSATION}")
if [[ ${#FILES[@]} -gt 0 ]]; then
  for f in "${FILES[@]}"; do
    preflight_args+=(--file "$f")
  done
fi
if ! node "${CAUSATION_PREFLIGHT_JS}" "${preflight_args[@]}" \
  > "${validated_findings_snapshot}"; then
  exit 1
fi

if [[ ${#FILES[@]} -gt 0 ]]; then
  node "${ATTACH_JS}" check "${FILES[@]}"
  for file in "${FILES[@]}"; do
    if [[ ! -f "${file}" ]]; then
      echo "File not found: ${file}" >&2
      exit 1
    fi
  done
  name_args=()
  for file in "${FILES[@]}"; do
    name_args+=(--file "${file}")
  done
  ATTACHMENT_NAMES=()
  while IFS= read -r name; do
    ATTACHMENT_NAMES+=("${name}")
  done < <(node "${WIKI_JS}" names "${name_args[@]}")
  if [[ ${#ATTACHMENT_NAMES[@]} -ne ${#FILES[@]} ]]; then
    echo "Could not resolve unique attachment names" >&2
    exit 1
  fi
fi

load_jira_env || exit 2
if [[ -z "${JIRA_API_TOKEN:-}" || -z "${JIRA_BASE_URL:-}" ]]; then
  echo "JIRA_API_TOKEN and JIRA_BASE_URL are required" >&2
  exit 2
fi

LOGIN="$(jira_user_email || true)"
if [[ -z "${LOGIN}" ]]; then
  echo "JIRA_USER_EMAIL or jira config login is required" >&2
  exit 2
fi

TITLE="${TITLE:-${ISSUE}}"
wiki_args=(--title "${TITLE}" --findings "${validated_findings_snapshot}")
if [[ ${#FILES[@]} -gt 0 ]]; then
  for file in "${FILES[@]}"; do
    wiki_args+=(--file "${file}")
  done
fi
WIKI="$(node "${WIKI_JS}" "${wiki_args[@]}")"
ATTACH_URL="$(node "${ATTACH_JS}" attachment-url "${JIRA_BASE_URL}" "${ISSUE}")"
COMMENT_URL="$(node "${ATTACH_JS}" comment-url "${JIRA_BASE_URL}" "${ISSUE}")"

if [[ "${DRY_RUN}" -eq 1 ]]; then
  printf '%s\n' "${ATTACH_URL}"
  printf '%s\n' "${COMMENT_URL}"
  printf '%s\n' "${WIKI}"
  exit 0
fi

# CDA_CURL overrides the curl binary so tests can inject a mock without live Jira.
CURL="${CDA_CURL:-curl}"
command -v "${CURL}" >/dev/null || {
  echo 'curl is required' >&2
  exit 2
}

attached=0
if [[ ${#FILES[@]} -gt 0 ]]; then
  for i in "${!FILES[@]}"; do
    file="${FILES[$i]}"
    name="${ATTACHMENT_NAMES[$i]}"
    attach_body="$(mktemp)"
    if ! "${CURL}" -sS --fail-with-body \
      --connect-timeout 10 \
      --max-time 60 \
      -u "${LOGIN}:${JIRA_API_TOKEN}" \
      -H 'X-Atlassian-Token: no-check' \
      -F "file=@${file};filename=${name}" \
      -o "${attach_body}" \
      "${ATTACH_URL}"; then
      cat "${attach_body}" >&2
      rm -f "${attach_body}"
      exit 1
    fi
    rm -f "${attach_body}"
    attached=$((attached + 1))
  done
fi

wiki_file="$(mktemp)"
payload_file="$(mktemp)"
comment_body="$(mktemp)"
printf '%s' "${WIKI}" > "${wiki_file}"
node "${ATTACH_JS}" payload "${wiki_file}" > "${payload_file}"

if ! "${CURL}" -sS --fail-with-body \
  --connect-timeout 10 \
  --max-time 60 \
  -u "${LOGIN}:${JIRA_API_TOKEN}" \
  -H 'Accept: application/json' \
  -H 'Content-Type: application/json' \
  -X POST \
  --data-binary @"${payload_file}" \
  -o "${comment_body}" \
  "${COMMENT_URL}"; then
  cat "${comment_body}" >&2
  if [[ "${attached}" -gt 0 ]]; then
    echo "Attached ${attached} file(s); comment failed. Re-run will re-upload those files." >&2
  fi
  exit 1
fi
