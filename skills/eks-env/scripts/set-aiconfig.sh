#!/usr/bin/env bash
# set-aiconfig.sh <alias|namespace> <path-to-aiconfig.json>
#
# Encodes the given aiconfig.json file as base64 and patches the
# <env-id>-ai-service-config Kubernetes secret, then restarts the
# collaboration pod so it picks up the new config.
#
# Usage:
#   bash skills/eks-env/scripts/set-aiconfig.sh v85h4 /tmp/aiconfig.json
#
# Idempotent: safe to run multiple times.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="/Users/xuyin/Documents/Repository/eks"

set_aiconfig() {
  local alias_or_ns="${1:?Usage: set-aiconfig.sh <alias|namespace> <path-to-aiconfig.json>}"
  local json_path="${2:?Usage: set-aiconfig.sh <alias|namespace> <path-to-aiconfig.json>}"

  local ns
  ns=$(resolve_ns "$alias_or_ns") || return 1

  local kubeconfig="$EKS_DIR/$ns.kubeconfig"
  if [[ ! -f "$kubeconfig" ]]; then
    echo "Error: kubeconfig not found: $kubeconfig" >&2
    return 1
  fi
  if [[ ! -f "$json_path" ]]; then
    echo "Error: aiconfig JSON not found: $json_path" >&2
    return 1
  fi

  echo "[$ns] Deriving env-id ..."
  local env_id
  env_id=$(KUBECONFIG="$kubeconfig" kubectl get pods -n "$ns" --no-headers 2>/dev/null \
    | awk '/iserver-0/{sub(/-iserver-0$/,"",$1); print $1}' | head -1)
  if [[ -z "$env_id" ]]; then
    echo "Error: could not derive env-id from iserver pod in $ns" >&2
    return 1
  fi

  local secret_name="${env_id}-ai-service-config"
  echo "[$ns] Secret: $secret_name"

  # Verify secret exists
  if ! KUBECONFIG="$kubeconfig" kubectl get secret "$secret_name" -n "$ns" &>/dev/null; then
    echo "Error: secret $secret_name not found in $ns" >&2
    return 1
  fi

  echo "[$ns] Encoding aiConfig.json ..."
  local b64
  b64=$(base64 < "$json_path" | tr -d '\n')

  echo "[$ns] Patching secret ..."
  KUBECONFIG="$kubeconfig" kubectl patch secret "$secret_name" -n "$ns" \
    --type='json' \
    -p="[{\"op\":\"replace\",\"path\":\"/data/aiConfig.json\",\"value\":\"${b64}\"}]"

  echo "[$ns] Verifying patch ..."
  KUBECONFIG="$kubeconfig" kubectl get secret "$secret_name" -n "$ns" -o json | python3 -c "
import sys,json,base64
d=json.load(sys.stdin)
val=d.get('data',{}).get('aiConfig.json','')
if val:
    print(base64.b64decode(val).decode())
else:
    print('WARNING: aiConfig.json key not found in secret', file=sys.stderr)
    sys.exit(1)
"

  echo ""
  echo "[$ns] Restarting collaboration pod ..."
  local collab_pod
  collab_pod=$(KUBECONFIG="$kubeconfig" kubectl get pods -n "$ns" --no-headers 2>/dev/null \
    | grep 'collaboration-[^i]' | grep -v 'init\|Completed' | awk '{print $1}' | head -1)
  if [[ -z "$collab_pod" ]]; then
    echo "Warning: collaboration pod not found — skipping restart" >&2
  else
    echo "[$ns] Deleting pod: $collab_pod"
    KUBECONFIG="$kubeconfig" kubectl delete pod "$collab_pod" -n "$ns"
    echo "[$ns] Pod deleted. Watch it restart:"
    echo "  KUBECONFIG=$kubeconfig kubectl get pods -n $ns -w | grep collab"
  fi

  echo "[$ns] aiConfig.json updated successfully."
}

set_aiconfig "$@"
