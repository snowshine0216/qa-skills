#!/usr/bin/env bash
# update-env.sh <namespace> [--version <microstrategyVersion>] [--revision <internalRevision>]
#
# Updates an MstrEnvironment YAML and applies it.
#   Cross-version upgrade: --version 26.06
#   Same-version upgrade:  --revision 2   (increments internalRevision)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="/Users/xuyin/Documents/Repository/eks"

usage() {
  echo "Usage: update-env.sh <namespace> [--version <version>] [--revision <revision>]"
  echo ""
  echo "  --version   Set a new microstrategyVersion (cross-version upgrade)"
  echo "  --revision  Set internalRevision (same-version upgrade, e.g. new Operator build)"
  echo ""
  echo "Examples:"
  echo "  update-env.sh env-ar1sr7v6ys5jhq96 --version 26.06"
  echo "  update-env.sh env-ar1sr7v6ys5jhq96 --revision 2"
  exit 1
}

update_env() {
  local ns
  ns=$(resolve_ns "${1:?$(usage)}") || return 1
  shift

  local new_version="" new_revision=""

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --version)  new_version="${2:?--version requires a value}";  shift 2 ;;
      --revision) new_revision="${2:?--revision requires a value}"; shift 2 ;;
      *) echo "Unknown option: $1" >&2; usage ;;
    esac
  done

  if [[ -z "$new_version" && -z "$new_revision" ]]; then
    echo "Error: provide at least --version or --revision" >&2
    usage
  fi

  local yaml="$EKS_DIR/$ns.yaml"
  local kubeconfig="$EKS_DIR/$ns.kubeconfig"

  if [[ ! -f "$yaml" ]];       then echo "Error: YAML not found: $yaml" >&2;             return 1; fi
  if [[ ! -f "$kubeconfig" ]]; then echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; fi

  # Apply version change
  if [[ -n "$new_version" ]]; then
    sed -i '' "s|microstrategyVersion:.*|microstrategyVersion: \"$new_version\"|" "$yaml"
    echo "Set microstrategyVersion = $new_version"
  fi

  # Apply internalRevision change (add if missing, update if present)
  if [[ -n "$new_revision" ]]; then
    if grep -q "internalRevision:" "$yaml"; then
      sed -i '' "s|internalRevision:.*|internalRevision: \"$new_revision\"|" "$yaml"
    else
      sed -i '' "s|microstrategyVersion:.*|&\n  internalRevision: \"$new_revision\"|" "$yaml"
    fi
    echo "Set internalRevision = $new_revision"
  fi

  echo "Applying $yaml ..."
  KUBECONFIG="$kubeconfig" kubectl apply -f "$yaml"
  echo ""
  echo "Monitor status:"
  echo "  export KUBECONFIG=$kubeconfig"
  echo "  kubectl get mstrenvironment $ns -n $ns -w"
}

update_env "$@"
