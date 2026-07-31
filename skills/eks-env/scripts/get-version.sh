#!/usr/bin/env bash
# get-version.sh <namespace>
# Prints the desired and installed MicroStrategy version for an environment.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="/Users/xuyin/Documents/Repository/eks"

get_version() {
  local ns
  ns=$(resolve_ns "${1:?Usage: get-version.sh <namespace|alias>}") || return 1
  local kubeconfig="$EKS_DIR/$ns.kubeconfig"

  if [[ ! -f "$kubeconfig" ]]; then
    echo "Error: kubeconfig not found: $kubeconfig" >&2
    return 1
  fi

  local cr_name
  cr_name=$(KUBECONFIG="$kubeconfig" resolve_cr_name "$ns") || return 1

  local desired installed internal_revision build_number
  desired=$(KUBECONFIG="$kubeconfig" kubectl get mstrenvironment "$cr_name" -n "$ns" \
    -o jsonpath='{.spec.microstrategyVersion}' 2>/dev/null)
  installed=$(KUBECONFIG="$kubeconfig" kubectl get mstrenvironment "$cr_name" -n "$ns" \
    -o jsonpath='{.status.installedVersion}' 2>/dev/null)
  internal_revision=$(KUBECONFIG="$kubeconfig" kubectl get mstrenvironment "$cr_name" -n "$ns" \
    -o jsonpath='{.spec.internalRevision}' 2>/dev/null)
  build_number=$(KUBECONFIG="$kubeconfig" kubectl get mstrenvironment "$cr_name" -n "$ns" \
    -o jsonpath='{.status.installedBuildNumber}' 2>/dev/null)

  echo "Namespace:         $ns"
  echo "Desired version:   ${desired:-(not set)}"
  echo "Installed version: ${installed:-(unknown)}"
  echo "Build number:      ${build_number:-(unknown)}"
  echo "internalRevision:  ${internal_revision:-(not set)}"
}

get_version "$@"
