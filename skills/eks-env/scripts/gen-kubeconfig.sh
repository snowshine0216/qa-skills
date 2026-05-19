#!/usr/bin/env bash
# gen-kubeconfig.sh — generate a kubeconfig file from a service-account token
#
# Usage:
#   bash skills/eks-env/scripts/gen-kubeconfig.sh \
#     --cluster <name> --server <url> --token <jwt> --namespace <ns> \
#     [--output <path>] [--no-skip-tls-verify]
#
# Default output: /Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
# Default TLS:    insecure-skip-tls-verify=true  (matching the EKS cluster)
#
# The generated context is named  sa-context-<cluster>
# The generated user is named     sa-user
set -euo pipefail

EKS_DIR="/Users/xuyin/Documents/Repository/eks"

usage() {
  cat >&2 <<EOF
Usage: gen-kubeconfig.sh \\
  --cluster <name>    cluster name (e.g. Cluster-CTC) \\
  --server  <url>     API server URL (e.g. https://10.16.34.50:6443) \\
  --token   <jwt>     service-account Bearer token \\
  --namespace <ns>    target namespace (e.g. env-yi0xg96n) \\
  [--output <path>]   output file (default: \$EKS_DIR/<namespace>.kubeconfig) \\
  [--no-skip-tls-verify]  enable TLS verification (default: skip)
EOF
}

CLUSTER_NAME=""
SERVER_URL=""
TOKEN=""
NAMESPACE=""
OUTPUT_PATH=""
SKIP_TLS_VERIFY="true"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --cluster)           CLUSTER_NAME="$2"; shift 2 ;;
    --server)            SERVER_URL="$2";   shift 2 ;;
    --token)             TOKEN="$2";        shift 2 ;;
    --namespace)         NAMESPACE="$2";    shift 2 ;;
    --output)            OUTPUT_PATH="$2";  shift 2 ;;
    --no-skip-tls-verify) SKIP_TLS_VERIFY="false"; shift ;;
    --help|-h)           usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 1 ;;
  esac
done

[[ -z "$CLUSTER_NAME" ]] && { echo "Error: --cluster is required" >&2; usage; exit 1; }
[[ -z "$SERVER_URL"   ]] && { echo "Error: --server is required"  >&2; usage; exit 1; }
[[ -z "$TOKEN"        ]] && { echo "Error: --token is required"   >&2; usage; exit 1; }
[[ -z "$NAMESPACE"    ]] && { echo "Error: --namespace is required" >&2; usage; exit 1; }

USER_NAME="sa-user"
CONTEXT_NAME="sa-context-${CLUSTER_NAME}"
OUTPUT_PATH="${OUTPUT_PATH:-$EKS_DIR/$NAMESPACE.kubeconfig}"

mkdir -p "$(dirname "$OUTPUT_PATH")"

cat > "$OUTPUT_PATH" <<EOF
apiVersion: v1
kind: Config
preferences: {}

clusters:
- name: ${CLUSTER_NAME}
  cluster:
    server: ${SERVER_URL}
    insecure-skip-tls-verify: ${SKIP_TLS_VERIFY}

users:
- name: ${USER_NAME}
  user:
    token: ${TOKEN}

contexts:
- name: ${CONTEXT_NAME}
  context:
    cluster: ${CLUSTER_NAME}
    user: ${USER_NAME}
    namespace: ${NAMESPACE}

current-context: ${CONTEXT_NAME}
EOF

echo "Kubeconfig written: $OUTPUT_PATH"
echo ""
echo "To use:"
echo "  export KUBECONFIG=$OUTPUT_PATH"
echo "  kubectl get pods -n $NAMESPACE"
