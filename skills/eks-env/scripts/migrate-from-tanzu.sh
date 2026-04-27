#!/usr/bin/env bash
# migrate-from-tanzu.sh — Tanzu TKGS -> EKS Anywhere migration for MstrEnvironment.
#
# Default mode: config-only — just configOverride.properties auto-merge,
# Library rollout restart, and smoke validation.
#
# Full mode: --mode full — config-only steps plus volumeMount audit, EKS
# backup, 22-entry manifest pull/push, web-rename, host-specific diff, and
# biweb rollout.
#
# Usage:
#   migrate-from-tanzu.sh <alias> [--mode config-only|full] [--yes] [--dry-run]
#                                 [--include-images-plugins]

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB="$HERE/lib"
DISCOVER="$LIB/migrate-discover.sh"
MERGE="$LIB/migrate-config-merge.py"
PROGRESS="$LIB/migrate-progress.sh"
# shellcheck source=lib/migrate-stages.sh
source "$LIB/migrate-stages.sh"

# ---------- arg parsing ----------
ALIAS=""
MODE="config-only"
YES=0
DRY_RUN=0
INCLUDE_IMAGES_PLUGINS=0

usage() {
  cat <<'EOF'
migrate-from-tanzu.sh <alias> [options]

Options:
  --mode config-only|full        Migration scope (default: config-only)
  --yes                          Skip y/N prompts (still snapshots EKS-current)
  --dry-run                      Pull + merge to disk; do not push or restart
  --include-images-plugins       (full mode only) include images/plugins entries
  -h | --help                    Show this help
EOF
}

while (($#)); do
  case "$1" in
    --mode) MODE="${2:-}"; shift 2;;
    --yes) YES=1; shift;;
    --dry-run) DRY_RUN=1; shift;;
    --include-images-plugins) INCLUDE_IMAGES_PLUGINS=1; shift;;
    -h|--help) usage; exit 0;;
    --*) echo "unknown flag: $1" >&2; usage; exit 2;;
    *)
      if [[ -z "$ALIAS" ]]; then ALIAS="$1"; shift
      else echo "unexpected positional arg: $1" >&2; exit 2
      fi;;
  esac
done

[[ -n "$ALIAS" ]] || { usage; exit 2; }
[[ "$MODE" == "config-only" || "$MODE" == "full" ]] || { echo "invalid --mode: $MODE" >&2; exit 2; }

# ---------- output dir ----------
REPO_ROOT="$(git -C "$HERE" rev-parse --show-toplevel 2>/dev/null || cd "$HERE/../../.." && pwd)"
RUN_DIR="$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/$ALIAS"
mkdir -p "$RUN_DIR/tanzu-source" "$RUN_DIR/eks-current"
LOG="$RUN_DIR/migration.log"
: > "$LOG"
stages_init "$RUN_DIR"

log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

# Initialize all discovery vars to empty (safe for write_header before discovery runs)
TANZU_CTX=""
TANZU_NS=""
EKS_KCFG=""
EKS_NS=""
DNS=""
TANZU_POD=""
TANZU_CTR=""
EKS_ENV_ID=""   # filled in by Phase 1
EKS_POD=""
EKS_CTR=""

write_header() {
  cat > "$RUN_DIR/header.tsv" <<EOF
alias	mode	tanzu_context	tanzu_namespace	tanzu_iserver_pod	eks_namespace	eks_iserver_pod	dns	eks_env_id
$ALIAS	$MODE	$TANZU_CTX	$TANZU_NS	$TANZU_POD	$EKS_NS	$EKS_POD	$DNS	$EKS_ENV_ID
EOF
}

emit_progress() {
  write_header
  bash "$PROGRESS" "$RUN_DIR" > "$RUN_DIR/progress.md" 2>/dev/null || true
  log "wrote $RUN_DIR/progress.md"
}

fail_run() {
  log "FATAL: $*"
  emit_progress 2>/dev/null || true
  exit 1
}

# Persist coordinates into header.tsv up-front; eks_env_id back-filled after Phase 1.
TANZU_CTX=$(bash "$DISCOVER" config "$ALIAS" tanzu_context) || fail_run "alias not found"
TANZU_NS=$(bash "$DISCOVER" config "$ALIAS" tanzu_namespace)
EKS_KCFG=$(bash "$DISCOVER" config "$ALIAS" eks_kubeconfig)
EKS_NS=$(bash "$DISCOVER" config "$ALIAS" eks_namespace)
DNS=$(bash "$DISCOVER" config "$ALIAS" dns)
TANZU_POD=$(bash "$DISCOVER" tanzu_iserver_pod "$ALIAS")
TANZU_CTR=$(bash "$DISCOVER" tanzu_iserver_container "$ALIAS")
write_header

# ---------- Phase 0 — auth & cluster sanity ----------
phase_0_auth() {
  read iso ms <<< "$(begin_stage 0 auth)"
  log "=== Phase 0 — auth & cluster sanity ==="
  if ! kubectl --context "$TANZU_CTX" get ns >/dev/null 2>&1; then
    end_stage 0 auth "$iso" "$ms" fail "tanzu context $TANZU_CTX not reachable"
    fail_run "tanzu context $TANZU_CTX not reachable — run 'login_auto' first?"
  fi
  local cluster
  cluster=$(kubectl --kubeconfig "$EKS_KCFG" cluster-info 2>&1 | head -1 || true)
  if [[ "$cluster" != *"10.16.34.50:6443"* ]]; then
    end_stage 0 auth "$iso" "$ms" fail "EKS control plane not 10.16.34.50:6443: $cluster"
    fail_run "EKS kubeconfig not pointing at 10.16.34.50:6443 — fix context"
  fi
  end_stage 0 auth "$iso" "$ms" pass "tanzu reachable; EKS control plane verified"
}

# ---------- Phase 1 — discovery ----------
phase_1_discovery() {
  read iso ms <<< "$(begin_stage 1 discovery)"
  log "=== Phase 1 — discovery ==="
  if ! EKS_ENV_ID=$(bash "$DISCOVER" eks_env_id "$ALIAS" 2>>"$LOG"); then
    end_stage 1 discovery "$iso" "$ms" fail "could not derive EKS env-id"
    fail_run "Phase 1 failed — see $LOG"
  fi
  EKS_POD="${EKS_ENV_ID}-iserver-0"
  EKS_CTR="${EKS_ENV_ID}-iserver"
  log "tanzu iserver: $TANZU_POD / container $TANZU_CTR"
  log "eks   iserver: $EKS_POD / container $EKS_CTR"
  end_stage 1 discovery "$iso" "$ms" pass "eks_env_id=$EKS_ENV_ID; library_deployment=${EKS_ENV_ID}-library"
  write_header   # back-fill eks_iserver_pod + eks_env_id
}

phase_0_auth
phase_1_discovery
log "Phases 0–1 done; further phases not yet implemented in this scaffold"
emit_progress
