#!/usr/bin/env bash
set -u

SCRIPT_DIR="${BASH_SOURCE[0]%/*}"
[[ "${SCRIPT_DIR}" == "${BASH_SOURCE[0]}" ]] && SCRIPT_DIR='.'
source "${SCRIPT_DIR}/../../../lib/freshness/minVersionGate.sh"
qa_skills_min_version_gate || exit 3

usage() {
  cat <<'USAGE'
Usage:
  bash skills/k3s-env/scripts/run.sh doctor <host>
  bash skills/k3s-env/scripts/run.sh cert-status <host>
  bash skills/k3s-env/scripts/run.sh help

Read-only diagnostics only. Certificate rotation is documented in
skills/k3s-env/references/certificate-rotation.md.
USAGE
}

run_probe() {
  local command_name="$1"
  local host="${2:-}"

  if [ -z "$host" ] || [ "$#" -ne 2 ]; then
    usage >&2
    return 1
  fi

  bash "$SCRIPT_DIR/k3s-doctor.sh" "$command_name" "$host"
}

main() {
  local command_name="${1:-help}"

  case "$command_name" in
    help|-h|--help)
      usage
      ;;
    doctor|cert-status)
      run_probe "$@"
      ;;
    *)
      printf 'Unknown command: %s\n' "$command_name" >&2
      usage >&2
      return 1
      ;;
  esac
}

main "$@"
