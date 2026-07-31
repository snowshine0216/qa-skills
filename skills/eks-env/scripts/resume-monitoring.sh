#!/usr/bin/env bash
# resume-monitoring.sh <namespace|alias> [--no-wait]
#
# CR-side recovery for an MstrEnvironment wedged in the mstr-operator's
# in-memory unrecoverable cache. Symptom: events repeat
#
#   Normal NoUpdate cloud.microstrategy.com/mstr-operator
#     MstrEnvironment environment status is not updated as expected:
#     The CR was failed last time and can not be recovered.
#
# The verdict lives in the operator pod's memory keyed by CR uid; plain spec
# re-apply, generation bumps, and `clear-operator-error.sh` all flow past the
# cache check and do nothing. The operator exposes
#
#   cloud.microstrategy.com/env-resume-monitoring
#
# as a CR-side recovery trigger. Webhook precondition:
# `status.environmentStatus=ERROR` (uppercase) — otherwise the webhook rejects
# the annotation with "Illegal operation, recover environment can only be
# performed when the environment is Error".
#
# This script encodes the two-step recovery:
#   1. Status-patch controllerState/environmentStatus to ERROR using
#      --field-manager=fabric8-kubernetes-client (matches the operator's
#      manager so no stale 'kubectl-patch' entry is left behind).
#   2. Apply the env-resume-monitoring annotation.
#
# Then verifies for up to 90s that "can not be recovered" events stop firing.
# If they keep firing, the operator pod itself must be restarted — see the
# fallback path printed at the end.
#
# Discovered on 3mfe8 (2026-05-27). See
# references/debug.md#operator-stuck-in-unrecoverable-cache.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"

usage() {
  cat <<EOF
Usage: resume-monitoring.sh <namespace|alias> [--no-wait]

Triggers the operator's CR-side recovery for the unrecoverable-cache verdict
via cloud.microstrategy.com/env-resume-monitoring. No cluster-admin needed.

Steps:
  1. Status-patch controllerState=ERROR, environmentStatus=ERROR (precondition)
  2. Annotate cloud.microstrategy.com/env-resume-monitoring=""
  3. Wait up to 90s and confirm 'can not be recovered' events stop

Options:
  --no-wait    Skip the post-fix verification loop. Use when you intend to
               keep working immediately and don't need confirmation.
  -h, --help   Show this message.

Examples:
  resume-monitoring.sh 3mfe8
  resume-monitoring.sh env-5lih6wl7pvpnrygl --no-wait

After this succeeds, the env will likely transition to OPERATOR_ERROR or a
different non-RUNNING state from whatever helm failure was previously masked
under the cache. That is progress, not regression — re-run eks-doctor to see
the new top signal. To then push a follow-on spec change, status-patch
controllerState/environmentStatus to RUNNING first to clear the admission
webhook for spec mutations.
EOF
  exit 1
}

main() {
  local ns_input="" wait_for_verify=1
  while [[ $# -gt 0 ]]; do
    case "$1" in
      -h|--help)  usage ;;
      --no-wait)  wait_for_verify=0; shift ;;
      -*)         echo "Unknown option: $1" >&2; usage ;;
      *)          if [[ -z "$ns_input" ]]; then ns_input="$1"; shift; else usage; fi ;;
    esac
  done
  [[ -n "$ns_input" ]] || usage

  local ns kubeconfig
  ns=$(resolve_ns "$ns_input") || return 1
  kubeconfig="$EKS_DIR/$ns.kubeconfig"
  [[ -f "$kubeconfig" ]] || { echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; }
  export KUBECONFIG="$kubeconfig"

  local cr_name
  cr_name=$(resolve_cr_name "$ns") || return 1

  # ---- preflight: are we actually in the unrecoverable-cache state? ---------
  local cr_uid
  cr_uid=$(kubectl get mstrenvironment "$cr_name" -n "$ns" -o jsonpath='{.metadata.uid}' 2>/dev/null) || {
    echo "Error: cannot read mstrenvironment/$cr_name in namespace $ns" >&2
    return 1
  }

  local cache_count=0
  if [[ -n "$cr_uid" ]]; then
    cache_count=$(kubectl get events -n "$ns" \
        --field-selector "involvedObject.uid=$cr_uid" \
        -o jsonpath='{range .items[*]}{.message}{"\n"}{end}' 2>/dev/null \
        | grep -c "can not be recovered" || true)
  fi

  echo "Namespace:        $ns"
  echo "CR uid:           $cr_uid"
  echo "Cache events:     $cache_count 'can not be recovered' event(s) in retained window"
  if [[ "$cache_count" -eq 0 ]]; then
    cat <<EOF

Note: no recent 'can not be recovered' events detected. The operator may
already be reconciling normally — running this recovery is harmless but
unnecessary. Continue if you have reason to believe the operator is still
stuck; otherwise check eks-doctor for the actual blocker.
EOF
  fi
  echo

  # ---- step 1: status-patch to ERROR ----------------------------------------
  echo "Step 1/2: patching status to ERROR (webhook precondition for the annotation)..."
  if ! kubectl patch mstrenvironment "$cr_name" -n "$ns" \
       --field-manager=fabric8-kubernetes-client \
       --type=merge --subresource status \
       --patch '{"status":{"controllerState":"ERROR","environmentStatus":"ERROR"}}'; then
    cat >&2 <<EOF

Error: status patch to ERROR failed. This usually means either:
  - the env is already in a state the webhook treats as terminal (e.g.
    DELETED), in which case recovery is not the right move; or
  - a different webhook is rejecting subresource patches.

Inspect: kubectl describe mstrenvironment $cr_name -n $ns
Fallback: cluster-admin pod restart (see references/debug.md).
EOF
    return 1
  fi
  echo

  # ---- step 2: apply the recovery annotation --------------------------------
  echo "Step 2/2: applying cloud.microstrategy.com/env-resume-monitoring annotation..."
  if ! kubectl annotate mstrenvironment "$cr_name" -n "$ns" \
       cloud.microstrategy.com/env-resume-monitoring="" --overwrite; then
    cat >&2 <<EOF

Error: annotation rejected by the admission webhook. The most likely cause is
that the env transitioned out of ERROR between step 1 and step 2 (the operator
overwrote it). Re-run this script — it is idempotent.

If the annotation is rejected consistently with "Illegal operation", the
operator version in this cluster may not support env-resume-monitoring. Fall
back to the cluster-admin operator pod restart documented in
references/debug.md#operator-stuck-in-unrecoverable-cache.
EOF
    return 1
  fi
  echo

  if [[ "$wait_for_verify" -eq 0 ]]; then
    echo "Skipping verification (--no-wait). Status / events should clear within ~60s."
    return 0
  fi

  # ---- verify: cache verdict should stop firing within ~60s ------------------
  # We count events *now* and again after waiting. If the count grows, the
  # annotation didn't clear the verdict — fall back to the operator restart.
  local before_count="$cache_count" deadline=$((SECONDS + 90)) after_count
  echo "Verifying recovery (up to 90s)..."
  while (( SECONDS < deadline )); do
    sleep 10
    after_count=$(kubectl get events -n "$ns" \
        --field-selector "involvedObject.uid=$cr_uid" \
        -o jsonpath='{range .items[*]}{.message}{"\n"}{end}' 2>/dev/null \
        | grep -c "can not be recovered" || true)
    # If no new events accumulated AND the operator wrote a status update, we win.
    if [[ "$after_count" -le "$before_count" ]]; then
      local current_ctrl
      current_ctrl=$(kubectl get mstrenvironment "$cr_name" -n "$ns" -o jsonpath='{.status.controllerState}' 2>/dev/null || true)
      if [[ "$current_ctrl" != "ERROR" ]]; then
        echo "OK: cache verdict cleared. controllerState is now $current_ctrl (was ERROR after our patch)."
        echo
        cat <<EOF
Next:
  - Run 'eks-doctor $ns_input' to see the new top signal. The env may now be in
    OPERATOR_ERROR or another state from whatever helm failure was previously
    masked under the cache — that is the real failure to fix.
  - To push a spec change (e.g. eks-jfrog), first re-clear the admission webhook:
      kubectl patch mstrenvironment $cr_name -n $ns \\
        --field-manager=fabric8-kubernetes-client \\
        --type=merge --subresource status \\
        --patch '{"status":{"controllerState":"RUNNING","environmentStatus":"RUNNING"}}'
    then run the wrapper immediately (operator overwrites status on next reconcile).
EOF
        return 0
      fi
    fi
  done

  # We waited 90s and either new events arrived or status stayed ERROR. That
  # usually means the operator didn't process the annotation — the in-memory
  # verdict survives and only a pod restart will clear it.
  after_count=${after_count:-$before_count}
  cat >&2 <<EOF

WARNING: recovery did not take.

  before: $before_count 'can not be recovered' events
  after:  $after_count

The operator did not transition the CR out of ERROR or kept emitting the cache
verdict. This is the fallback case — the operator pod must be restarted, which
requires a cluster-admin kubeconfig and affects every env that operator manages:

  kubectl get deploy -A | grep -i mstr-operator
  kubectl rollout restart deploy/<mstr-operator-deploy> -n <operator-ns>

See: skills/eks-env/references/debug.md#operator-stuck-in-unrecoverable-cache
EOF
  return 2
}

main "$@"
