#!/usr/bin/env bash
# backup-sso-s3.sh <namespace|alias> [options]
#
# Create an MstrBackup and upload the resulting tarball to S3 using your LOCAL
# AWS session (e.g. after `aws sso login`) instead of a static in-cluster
# access-key/secret secret.
#
# Why this exists (vs backup-to-s3.sh):
#   backup-to-s3.sh attaches an `s3_compatible` fileHandler to the MstrBackup,
#   so the operator's in-cluster handler ships the tarball using a static
#   ACCESS_KEY/SECRET_KEY stored in a Kubernetes secret. That cannot use AWS SSO
#   temporary credentials (they require a session token and expire hourly).
#
# How it works (verified against pq2sm + u6btx, 2026-06-08):
#   A fileHandler-LESS MstrBackup (`spec.backupTemplate: {}`) makes the operator
#   produce the tarball but perform NO upload. Observed facts that drive the flow:
#     - `status.backupResult.filePath` is EMPTY for a handler-less backup.
#     - The archive is NOT placed in ContainerState/backup.tar.gz. It stays in a
#       per-run working dir on the shared NFS PVC:
#         <pvc>/<release>/logs/mstrbak-service/<backup-pod>/<release>-iserver-0-<ts>.tar.gz
#     - The backup Job pod ends Completed (cannot exec into it).
#     - `kubectl exec ... cat` of a multi-GB file truncates near the end, so we
#       do NOT stream the tarball through the local machine. Instead a read-only
#       helper pod (mstrbak-service image, has python3+boto3) uploads straight to
#       S3 (cluster -> S3, the reliable path) using your exported SSO credentials.
#
# Flow:
#   1. Preflight: local AWS session + target bucket reachable.
#   2. Submit `spec.backupTemplate: {}` MstrBackup; wait for SUCCEEDED.
#   3. Spawn a read-only helper pod (reuses the backup Job pod's image + pull
#      secret; mounts the env NFS PVC; istio + fsGroup-chown disabled).
#   4. Locate the fresh archive in the per-run logs dir; verify mtime >= submit;
#      read env_name; run `gzip -t` for integrity.
#   5. boto3 multipart upload pod -> s3://<bucket>/<env_name>/<object>; verify the
#      uploaded ContentLength equals the source size.
#   6. Delete the helper pod and (unless --keep-cr) the MstrBackup CR.
#
# Usage:
#   backup-sso-s3.sh pq2sm
#   backup-sso-s3.sh pq2sm --s3-url s3://mci-dev-mstrbak/mci-pq2sm-dev/
#   backup-sso-s3.sh u6btx --s3-url s3://mci-dev-mstrbak/mci-u6btx-dev/ --keep-cr
#
# Env:
#   EKS_DIR            default /Users/xuyin/Documents/Repository/eks
#   BACKUP_S3_BUCKET   default mci-dev-mstrbak (folder defaults to env_name)
#   BACKUP_S3_REGION   default us-east-1
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=resolve-ns.sh
source "$SCRIPT_DIR/resolve-ns.sh"

EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-mci-dev-mstrbak}"
BACKUP_S3_REGION="${BACKUP_S3_REGION:-us-east-1}"
POLL_INTERVAL="${POLL_INTERVAL:-30}"
POLL_MAX="${POLL_MAX:-180}"   # 180 * 30s = 90 min ceiling (large cube sets are slow)

# --- pure helper: derive the final S3 destination URL ------------------------
#   derive_s3_dest <bucket> <env_name> <object> [s3_url_override]
# With an override, the object is appended to it (override = prefix dir).
derive_s3_dest() {
  local bucket="$1" env_name="$2" object="$3" override="${4:-}"
  if [[ -n "$override" ]]; then
    printf '%s/%s\n' "${override%/}" "$object"
  else
    printf 's3://%s/%s/%s\n' "$bucket" "$env_name" "$object"
  fi
}

# --- pure helper: build the canonical object name ----------------------------
# The on-PVC archive is named after the pod (<release>-iserver-0-<ts>.tar.gz);
# rename to the env_name convention (<env_name>-iserver-0-<ts>.tar.gz) so objects
# match what the handler-based path produces. Falls back to the raw basename.
#   derive_object_name <env_name> <archive_basename>
derive_object_name() {
  local env_name="$1" base="$2" suffix
  suffix="${base#*-iserver-0-}"
  if [[ "$suffix" == "$base" || -z "$env_name" ]]; then
    printf '%s\n' "$base"
  else
    printf '%s-iserver-0-%s\n' "$env_name" "$suffix"
  fi
}

# When sourced for unit tests, stop here (don't run main).
[[ "${BASH_SOURCE[0]}" == "${0}" ]] || return 0

usage() {
  sed -n '2,50p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 1
}

# --- arg parsing -------------------------------------------------------------
[[ $# -ge 1 && "$1" != "-h" && "$1" != "--help" ]] || usage
NS_INPUT="$1"; shift
S3_URL_OVERRIDE=""
KEEP_CR=0
IMAGE_OVERRIDE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --s3-url) S3_URL_OVERRIDE="$2"; shift 2 ;;
    --bucket) BACKUP_S3_BUCKET="$2"; shift 2 ;;
    --region) BACKUP_S3_REGION="$2"; shift 2 ;;
    --image)  IMAGE_OVERRIDE="$2"; shift 2 ;;
    --keep-cr) KEEP_CR=1; shift ;;
    -h|--help) usage ;;
    *) echo "Unknown option: $1" >&2; usage ;;
  esac
done

NS=$(resolve_ns "$NS_INPUT") || exit 1
KUBECONFIG_PATH="$EKS_DIR/$NS.kubeconfig"
[[ -f "$KUBECONFIG_PATH" ]] || { echo "Error: kubeconfig not found: $KUBECONFIG_PATH" >&2; exit 1; }
export KUBECONFIG="$KUBECONFIG_PATH"

log() { printf '\033[1m[%s]\033[0m %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf '\033[31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }
kc()  { kubectl -n "$NS" "$@"; }

HELPER=""
cleanup() { [[ -n "$HELPER" ]] && kc delete pod "$HELPER" --grace-period=5 --wait=false >/dev/null 2>&1 || true; }
trap cleanup EXIT

# --- 1) preflight ------------------------------------------------------------
command -v aws >/dev/null 2>&1 || die "aws CLI not found on PATH"
log "Verifying local AWS session..."
aws sts get-caller-identity >/dev/null 2>&1 \
  || die "No valid AWS session. Run 'aws sso login' and retry."
aws s3 ls "s3://${BACKUP_S3_BUCKET}/" >/dev/null 2>&1 \
  || die "Cannot list s3://${BACKUP_S3_BUCKET}/ with the current session."

ISERVER_POD=$(kc get pods -o name 2>/dev/null | sed 's#pod/##' | grep -E '\-iserver-0$' | head -1)
[[ -n "$ISERVER_POD" ]] || die "No iserver-0 pod found in $NS"
RELEASE="${ISERVER_POD%-iserver-0}"          # e.g. mstr-env-0gcea
PVC_CLAIM="${RELEASE}-persistent-storage"
log "release=$RELEASE  pvc=$PVC_CLAIM"

# --- 2) submit fileHandler-less backup, wait for SUCCEEDED -------------------
SUBMIT_EPOCH=$(date -u +%s)
BACKUP_NAME="backup-${NS}-$(date -u +%Y%m%d%H%M%S)"
log "Submitting fileHandler-less MstrBackup: $BACKUP_NAME"
kc apply -f - >/dev/null <<EOF
apiVersion: cloud.microstrategy.com/v1
kind: MstrBackup
metadata:
  name: ${BACKUP_NAME}
  namespace: ${NS}
spec:
  backupTemplate: {}
EOF

STATUS=""
for ((i = 1; i <= POLL_MAX; i++)); do
  STATUS=$(kc get mstrbackup "$BACKUP_NAME" -o jsonpath='{.status.backupStatus}' 2>/dev/null || true)
  case "$STATUS" in
    SUCCEEDED) log "Backup SUCCEEDED"; break ;;
    FAILED_TO_BACKUP|REJECTED|FAILED_IN_HANDLER)
      kc get mstrbackup "$BACKUP_NAME" -o yaml | sed -n '/^status:/,$p' >&2
      die "Backup terminal state: $STATUS" ;;
    *) log "status=${STATUS:-<pending>} (${i}/${POLL_MAX}); waiting ${POLL_INTERVAL}s..."; sleep "$POLL_INTERVAL" ;;
  esac
done
[[ "$STATUS" == "SUCCEEDED" ]] || die "Backup did not reach SUCCEEDED in time (last: ${STATUS:-none})"

# --- 3) spawn read-only helper pod ------------------------------------------
BACKUP_POD=$(kc get pods -o name 2>/dev/null | sed 's#pod/##' | grep -E "^${RELEASE}-backup-" | head -1)
IMAGE="$IMAGE_OVERRIDE"
PULL_SECRETS=""
if [[ -n "$BACKUP_POD" ]]; then
  [[ -n "$IMAGE" ]] || IMAGE=$(kc get pod "$BACKUP_POD" -o jsonpath='{.spec.containers[0].image}' 2>/dev/null)
  # Copy ALL imagePullSecrets, not just [0]: the mstrbak-service image lives on
  # JFrog, whose creds are typically the 2nd secret (the 1st auths only to ACR).
  # Copying only [0] gets a 401 Unauthorized when the helper lands on a node that
  # doesn't already have the image cached (anonymous JFrog pull -> 401).
  PULL_SECRETS=$(kc get pod "$BACKUP_POD" -o jsonpath='{range .spec.imagePullSecrets[*]}{.name}{"\n"}{end}' 2>/dev/null)
fi
[[ -n "$IMAGE" ]] || die "Could not resolve a helper image; pass --image <mstrbak-service image>"
log "helper image=$IMAGE  pullSecrets=$(printf '%s' "${PULL_SECRETS:-<none>}" | tr '\n' ',' | sed 's/,$//')"

HELPER="mstrbak-fetch-${RELEASE}"
kc delete pod "$HELPER" --ignore-not-found --grace-period=0 --force >/dev/null 2>&1 || true
PULL_BLOCK=""
if [[ -n "$PULL_SECRETS" ]]; then
  PULL_BLOCK="  imagePullSecrets:"
  while IFS= read -r ps; do
    [[ -n "$ps" ]] && PULL_BLOCK+=$'\n    - name: '"$ps"
  done <<< "$PULL_SECRETS"
fi
kc apply -f - >/dev/null <<EOF
apiVersion: v1
kind: Pod
metadata:
  name: ${HELPER}
  namespace: ${NS}
  annotations:
    sidecar.istio.io/inject: "false"
spec:
  restartPolicy: Never
${PULL_BLOCK}
  securityContext:
    runAsUser: 1000
    fsGroupChangePolicy: OnRootMismatch
  containers:
    - name: fetch
      image: ${IMAGE}
      command: ["sleep", "7200"]
      volumeMounts:
        - name: fileshare
          mountPath: /pvc
          readOnly: true
  volumes:
    - name: fileshare
      persistentVolumeClaim:
        claimName: ${PVC_CLAIM}
EOF
log "Waiting for helper pod $HELPER ..."
# 300s (not 120s): on a cold node the large mstrbak-service image must be pulled
# from JFrog before the pod goes Ready, which can exceed 2 min under registry load.
kc wait --for=condition=Ready "pod/$HELPER" --timeout=300s >/dev/null \
  || { kc describe pod "$HELPER" 2>/dev/null | sed -n '/Events:/,$p' | head -20 >&2; \
       die "Helper pod did not become Ready (see events above)"; }

# --- 4) locate archive, verify freshness, read env_name, integrity ----------
LOGS_DIR="/pvc/${RELEASE}/logs/mstrbak-service"
ARCHIVE=$(kc exec "$HELPER" -- sh -c \
  "find '$LOGS_DIR' -name '*-iserver-0-*.tar.gz' -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -1 | cut -d' ' -f2-")
[[ -n "$ARCHIVE" ]] || die "No archive found under $LOGS_DIR"
FILE_EPOCH=$(kc exec "$HELPER" -- stat -c '%Y' "$ARCHIVE" 2>/dev/null || echo 0)
[[ "$FILE_EPOCH" =~ ^[0-9]+$ && "$FILE_EPOCH" -ge $((SUBMIT_EPOCH - 5)) ]] \
  || die "Archive $ARCHIVE predates this backup (mtime=$FILE_EPOCH < submit=$SUBMIT_EPOCH); refusing stale upload."
SRC_SIZE=$(kc exec "$HELPER" -- stat -c '%s' "$ARCHIVE")
[[ "$SRC_SIZE" =~ ^[0-9]+$ && "$SRC_SIZE" -gt 0 ]] || die "Bad source size: $SRC_SIZE"

ENV_NAME=$(kc exec "$HELPER" -- sh -c \
  "cat \"\$(dirname '$ARCHIVE')/mstrbak_backup_summary.json\" 2>/dev/null" \
  | sed -n 's/.*"env_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
[[ -n "$ENV_NAME" ]] || ENV_NAME="$RELEASE"

OBJECT_NAME=$(derive_object_name "$ENV_NAME" "$(basename "$ARCHIVE")")
DEST=$(derive_s3_dest "$BACKUP_S3_BUCKET" "$ENV_NAME" "$OBJECT_NAME" "$S3_URL_OVERRIDE")
log "archive=$ARCHIVE"
log "size=$SRC_SIZE  env_name=$ENV_NAME  dest=$DEST"

log "Integrity check (gzip -t) ..."
kc exec "$HELPER" -- gzip -t "$ARCHIVE" || die "Archive failed gzip integrity test"

# --- 5) boto3 multipart upload pod -> S3, verify size -----------------------
S3_KEY="${DEST#s3://*/}"
S3_BKT="${DEST#s3://}"; S3_BKT="${S3_BKT%%/*}"
log "Uploading (boto3, cluster -> S3) ..."
eval "$(aws configure export-credentials --format env)"
kc exec -i "$HELPER" -- env \
  AWS_ACCESS_KEY_ID="$AWS_ACCESS_KEY_ID" \
  AWS_SECRET_ACCESS_KEY="$AWS_SECRET_ACCESS_KEY" \
  AWS_SESSION_TOKEN="${AWS_SESSION_TOKEN:-}" \
  AWS_DEFAULT_REGION="$BACKUP_S3_REGION" \
  ARCH="$ARCHIVE" BKT="$S3_BKT" KEY="$S3_KEY" EXPECT="$SRC_SIZE" \
  python3 - <<'PY'
import boto3, os, sys
from boto3.s3.transfer import TransferConfig
arch=os.environ["ARCH"]; bkt=os.environ["BKT"]; key=os.environ["KEY"]; expect=int(os.environ["EXPECT"])
src=os.path.getsize(arch)
if src != expect:
    print(f"ABORT: source size {src} != expected {expect}"); sys.exit(3)
cfg=TransferConfig(multipart_threshold=64*1024*1024, multipart_chunksize=64*1024*1024, max_concurrency=4)
s3=boto3.client("s3")
s3.upload_file(arch, bkt, key, Config=cfg)
rsize=s3.head_object(Bucket=bkt, Key=key)["ContentLength"]
print(f"remote_size={rsize} match={rsize==src}")
sys.exit(0 if rsize == src else 4)
PY
log "Upload verified: $SRC_SIZE bytes at $DEST"

# --- 6) cleanup --------------------------------------------------------------
if [[ "$KEEP_CR" -eq 0 ]]; then
  kc delete mstrbackup "$BACKUP_NAME" --wait=false >/dev/null 2>&1 || true
  log "Deleted MstrBackup CR $BACKUP_NAME (use --keep-cr to retain)."
fi
echo
log "DONE -> $DEST"
