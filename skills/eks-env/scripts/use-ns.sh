#!/usr/bin/env bash
# use-ns.sh <namespace>
# Exports KUBECONFIG for the given namespace and prints the export command
# so it can be eval'd in the caller's shell:
#   eval "$(bash skills/eks-env/scripts/use-ns.sh <namespace>)"
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="/Users/xuyin/Documents/Repository/eks"

use_ns() {
  local ns
  ns=$(resolve_ns "${1:?Usage: use-ns.sh <namespace|alias>}") || return 1
  local kubeconfig="$EKS_DIR/$ns.kubeconfig"

  if [[ ! -f "$kubeconfig" ]]; then
    echo "Error: kubeconfig not found: $kubeconfig" >&2
    return 1
  fi

  # Print the export so the caller can eval it
  echo "export KUBECONFIG=$kubeconfig"
  echo "# Switched to namespace: $ns" >&2
  echo "# Verify with: kubectl get pods -n $ns" >&2
}

use_ns "$@"
