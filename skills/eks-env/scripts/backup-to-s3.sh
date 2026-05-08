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

# Update if your local path differs
EKS_DIR="${EKS_DIR:-/Users/xuezhang/Documents/Repository/eks}"

# Default S3 config; override via env vars when needed.
BACKUP_S3_ENDPOINT="${BACKUP_S3_ENDPOINT:-https://s3.us-east-1.amazonaws.com}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-mci-dev-backups}"

# Alias -> namespace mapping
to_namespace() {
  case "$1" in
    u6btx) echo "env-ar1sr7v6ys5jhq96" ;;
    pq2sm) echo "env-h3j8i7mvvjo85j7g" ;;
    v85h4) echo "env-mdhjqg9uxfde763c" ;;
    wix8a) echo "env-6gkvdnj2qdswsvp4" ;;
    o2fz9) echo "env-bbgp86oxt9myb7h9" ;;
    jlonq) echo "env-o0glv9rywnajqv7i" ;;
    pkb3f) echo "env-8s08da361qq2jqje" ;;
    3mfe8) echo "env-5lih6wl7pvpnrygl" ;;
    9ahb2) echo "env-xt7onwm5e9yt8dwa" ;;
    cainb) echo "env-fa80od80v0elfksv" ;;
    lod74) echo "env-kozcqnp2we5nr1uk" ;;
    env-*) echo "$1" ;;
    *) echo "Unknown alias: $1"; exit 1 ;;
  esac
}

NS="$(to_namespace "$TARGET")"
KUBECONFIG_PATH="${EKS_DIR}/${NS}.kubeconfig"
[[ -f "$KUBECONFIG_PATH" ]] || { echo "kubeconfig not found: $KUBECONFIG_PATH"; exit 1; }
export KUBECONFIG="$KUBECONFIG_PATH"

SECRET_NAME="mstr-backup-s3-credentials"
BACKUP_NAME="backup-${NS}-$(date +%Y%m%d%H%M%S)"
YAML_PATH="${EKS_DIR}/${BACKUP_NAME}.yaml"
S3_URL="s3://${BACKUP_S3_BUCKET}/${NS}/"

echo "Namespace: $NS"
echo "Kubeconfig: $KUBECONFIG"
echo "S3 URL: $S3_URL"

# Guardrail: backup admission webhook requires MstrEnvironment to be RUNNING.
get_environment_status() {
  kubectl get mstrenvironment "$NS" -n "$NS" -o jsonpath='{.status.environmentStatus}' 2>/dev/null
}

ENV_STATUS="$(get_environment_status)"
if [[ -z "$ENV_STATUS" ]]; then
  echo "Unable to read MstrEnvironment status for '$NS'."
  echo "Make sure the namespace exists and kubeconfig points to the EKS cluster, then retry."
  exit 1
fi

if [[ "$ENV_STATUS" != "RUNNING" ]]; then
  echo "Backup skipped: environment '$NS' is not RUNNING (current: $ENV_STATUS)."
  echo "Wait until it reaches RUNNING, then rerun: bash skills/eks-env/scripts/backup-to-s3.sh $TARGET"
  exit 1
fi

# 1) Check if secret exists; create only if missing or credentials differ
secret_exists() {
  kubectl get secret "$SECRET_NAME" -n "$NS" &>/dev/null
}

secret_matches_credentials() {
  local ak=$(kubectl get secret "$SECRET_NAME" -n "$NS" -o jsonpath='{.data.accessKeyId}' | base64 -d)
  local sk=$(kubectl get secret "$SECRET_NAME" -n "$NS" -o jsonpath='{.data.secretAccessKey}' | base64 -d)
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
        --from-literal=accessKeyId="$BACKUP_ACCESS_KEY" \
        --from-literal=secretAccessKey="$BACKUP_SECRET_KEY"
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
    --from-literal=accessKeyId="$BACKUP_ACCESS_KEY" \
    --from-literal=secretAccessKey="$BACKUP_SECRET_KEY"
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
