#!/usr/bin/env bash
# migrate-nfs.sh <alias|namespace> --to-sc <storage-class> (--backup | --backup-s3 <s3url>) [options]
#
# Recreate an EKS-Anywhere MstrEnvironment on a different NFS storage class.
# storageClassName is IMMUTABLE, so the flow captures retained state, validates
# a backup, deletes/recreates the environment, and verifies restoration.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=resolve-ns.sh
source "$SCRIPT_DIR/resolve-ns.sh"

EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-mci-dev-mstrbak}"
ADMIN_KUBECONFIG="${ADMIN_KUBECONFIG:-$HOME/.kube/config}"
ADMIN_CONTEXT="${ADMIN_CONTEXT:-sa-context-Cluster-CTC}"
WAIT_MAX="${WAIT_MAX:-80}"
MIGRATE_CAPTURE_TIMEOUT_SECONDS="${MIGRATE_CAPTURE_TIMEOUT_SECONDS:-30}"
RENDER_PY="$SCRIPT_DIR/lib/render-recreate-yaml.py"

usage() { sed -n '2,6p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 2; }

# This parsing section has no cluster I/O so it remains sourceable by unit tests.
[[ $# -ge 1 && "$1" != "-h" && "$1" != "--help" ]] || usage
NS_INPUT="$1"; shift
TO_SC=""; BACKUP_S3_URL=""; DO_BACKUP=0; DRY_RUN=0; ASSUME_YES=0; NO_WAIT=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --to-sc)
      [[ $# -ge 2 && -n "$2" && "$2" != --* ]] || { echo "Error: --to-sc requires a value" >&2; usage; }
      TO_SC="$2"; shift 2 ;;
    --backup-s3)
      [[ $# -ge 2 && -n "$2" && "$2" != --* ]] || { echo "Error: --backup-s3 requires a value" >&2; usage; }
      BACKUP_S3_URL="$2"; shift 2 ;;
    --backup) DO_BACKUP=1; shift ;;
    --bucket)
      [[ $# -ge 2 && -n "$2" && "$2" != --* ]] || { echo "Error: --bucket requires a value" >&2; usage; }
      BACKUP_S3_BUCKET="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --no-wait) NO_WAIT=1; shift ;;
    --yes) ASSUME_YES=1; shift ;;
    -h|--help) usage ;;
    *) echo "Error: unknown option '$1'" >&2; usage ;;
  esac
done
[[ -n "$TO_SC" ]] || { echo "Error: --to-sc <storage-class> is required" >&2; usage; }
[[ "$TO_SC" =~ ^[a-z0-9]([-a-z0-9.]*[a-z0-9])?$ ]] \
  || { echo "Error: invalid storage class name: $TO_SC" >&2; usage; }
if [[ "$DO_BACKUP" -eq 1 && -n "$BACKUP_S3_URL" ]]; then echo "Error: pass either --backup OR --backup-s3 <url>, not both" >&2; usage; fi
if [[ "$DO_BACKUP" -eq 0 && -z "$BACKUP_S3_URL" ]]; then echo "Error: a backup source is required: --backup (run eks-backup-sso) or --backup-s3 <s3url>" >&2; usage; fi

NS=$(resolve_ns "$NS_INPUT") || exit 1
KUBECONFIG_PATH="$EKS_DIR/$NS.kubeconfig"
[[ -f "$KUBECONFIG_PATH" ]] || { echo "Error: kubeconfig not found: $KUBECONFIG_PATH" >&2; exit 1; }
[[ "${BASH_SOURCE[0]}" == "${0}" ]] || return 0

log() { printf '\033[1m[%s]\033[0m %s\n' "$(date -u +%H:%M:%S)" "$*"; }
die() { printf '\033[31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }
kc() { kubectl --request-timeout="${MIGRATE_KUBECTL_REQUEST_TIMEOUT:-120s}" --kubeconfig "$KUBECONFIG_PATH" -n "$NS" "$@"; }
admin_kc() { kubectl --request-timeout="${MIGRATE_KUBECTL_REQUEST_TIMEOUT:-120s}" --kubeconfig "$ADMIN_KUBECONFIG" --context "$ADMIN_CONTEXT" "$@"; }
source "$SCRIPT_DIR/lib/nfs-capture.sh"
source "$SCRIPT_DIR/lib/nfs-plugin-retention.sh"
source "$SCRIPT_DIR/lib/nfs-post-restore.sh"
source "$SCRIPT_DIR/lib/nfs-spec-retention.sh"
source "$SCRIPT_DIR/lib/nfs-state-capture.sh"
source "$SCRIPT_DIR/lib/nfs-source-guard.sh"
source "$SCRIPT_DIR/lib/nfs-migration-flow.sh"

command -v aws >/dev/null 2>&1 || die "aws CLI not found on PATH"
[[ "$MIGRATE_CAPTURE_TIMEOUT_SECONDS" =~ ^[1-9][0-9]*$ ]] || die "MIGRATE_CAPTURE_TIMEOUT_SECONDS must be a positive integer (got '$MIGRATE_CAPTURE_TIMEOUT_SECONDS')"
[[ -f "$RENDER_PY" ]] || die "render helper not found: $RENDER_PY"
OUT_DIR="$EKS_DIR/${NS}-nfs-migrate"
mkdir -p "$OUT_DIR"
CR_NAME=$(KUBECONFIG="$KUBECONFIG_PATH" resolve_cr_name "$NS") || die "No MstrEnvironment CR in namespace $NS (or cluster unreachable)"
log "Resolved CR name: $CR_NAME (namespace $NS)"
run_nfs_migration
