#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   BACKUP_ACCESS_KEY=... BACKUP_SECRET_KEY=... BACKUP_S3_ENDPOINT=... BACKUP_S3_BUCKET=... \
#   bash backup-to-s3.sh <alias-or-namespace>
#
# Example:
#   BACKUP_ACCESS_KEY='YOUR_ACCESS_KEY' \
#   BACKUP_SECRET_KEY='YOUR_SECRET_KEY' \
#   BACKUP_S3_ENDPOINT='https://s3.us-east-1.amazonaws.com' \
#   BACKUP_S3_BUCKET='mci-dev-backups' \
#   bash backup-to-s3.sh o2fz9

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <alias-or-namespace>"
  exit 1
fi

TARGET="$1"

# Resolve this script's directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../../../" && pwd)"

# Shared alias -> namespace resolver (all 22 aliases). Keeps this script in sync
# with the rest of eks-env instead of carrying a private partial map.
# shellcheck source=resolve-ns.sh
source "$SCRIPT_DIR/resolve-ns.sh"

# Update if your local path differs
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"

# Default S3 config; override via env vars when needed.
BACKUP_S3_ENDPOINT="${BACKUP_S3_ENDPOINT:-https://s3.us-east-1.amazonaws.com}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-mci-dev-backups}"

NS="$(resolve_ns "$TARGET")" || exit 1
KUBECONFIG_PATH="${EKS_DIR}/${NS}.kubeconfig"
[[ -f "$KUBECONFIG_PATH" ]] || { echo "kubeconfig not found: $KUBECONFIG_PATH"; exit 1; }
export KUBECONFIG="$KUBECONFIG_PATH"

SECRET_NAME="s3-credentials"
BACKUP_NAME="backup-${NS}-$(date +%Y%m%d%H%M%S)"
YAML_PATH="${EKS_DIR}/${BACKUP_NAME}.yaml"
S3_URL="s3://${BACKUP_S3_BUCKET}/${NS}/"

echo "Namespace: $NS"
echo "Kubeconfig: $KUBECONFIG"
echo "S3 URL: $S3_URL"

# 1) Check if secret exists; create only if missing or credentials differ
secret_exists() {
  kubectl get secret "$SECRET_NAME" -n "$NS" &>/dev/null
}

secret_matches_credentials() {
  local ak=$(kubectl get secret "$SECRET_NAME" -n "$NS" -o jsonpath='{.data.ACCESS_KEY}' | base64 -d)
  local sk=$(kubectl get secret "$SECRET_NAME" -n "$NS" -o jsonpath='{.data.SECRET_KEY}' | base64 -d)
  [[ "$ak" == "$BACKUP_ACCESS_KEY" ]] && [[ "$sk" == "$BACKUP_SECRET_KEY" ]]
}

if secret_exists; then
  if [[ -n "${BACKUP_ACCESS_KEY:-}" ]] && [[ -n "${BACKUP_SECRET_KEY:-}" ]]; then
    # Both credentials provided - check if they match
    if secret_matches_credentials; then
      echo "Secret '$SECRET_NAME' already exists and matches credentials. Skipping."
    else
      echo "Secret '$SECRET_NAME' exists but credentials differ. Updating..."
      kubectl create secret generic "$SECRET_NAME" \
        -n "$NS" \
        --from-literal=ACCESS_KEY="$BACKUP_ACCESS_KEY" \
        --from-literal=SECRET_KEY="$BACKUP_SECRET_KEY" \
        --dry-run=client -o yaml | kubectl apply -f -
    fi
  else
    # No credentials provided - use existing secret
    echo "Secret '$SECRET_NAME' already exists and credentials not provided. Using existing secret."
  fi
else
  # Secret does not exist - credentials are required
  : "${BACKUP_ACCESS_KEY:?BACKUP_ACCESS_KEY is required (secret does not exist)}"
  : "${BACKUP_SECRET_KEY:?BACKUP_SECRET_KEY is required (secret does not exist)}"
  echo "Creating new secret '$SECRET_NAME'..."
  kubectl create secret generic "$SECRET_NAME" \
    -n "$NS" \
    --from-literal=ACCESS_KEY="$BACKUP_ACCESS_KEY" \
    --from-literal=SECRET_KEY="$BACKUP_SECRET_KEY" \
    --dry-run=client -o yaml | kubectl apply -f -
fi

# 2) Generate backup yaml
cat > "$YAML_PATH" <<EOF
apiVersion: cloud.microstrategy.com/v1
kind: MstrBackup
metadata:
  name: ${BACKUP_NAME}
  namespace: ${NS}
spec:
  backupTemplate:
    fileHandler:
      preset: s3_compatible
      maxRetries: 3
      presetSettings:
        endpoint: ${BACKUP_S3_ENDPOINT}
        url: ${S3_URL}
        secretName: ${SECRET_NAME}
        forcePathStyle: true
        useHttps: true
EOF

echo "Generated: $YAML_PATH"

# 3) Apply backup yaml
kubectl apply -f "$YAML_PATH"

echo
echo "Submitted backup: $BACKUP_NAME"
echo "Check progress with:"
echo "  kubectl get mstrbackup -n $NS"
echo "  kubectl describe mstrbackup $BACKUP_NAME -n $NS | grep -E 'Backup Status|Handler Job Name|Backup Job Name:' -A 2"
