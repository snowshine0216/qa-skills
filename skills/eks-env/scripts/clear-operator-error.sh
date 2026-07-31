#!/usr/bin/env bash
# clear-operator-error.sh <namespace|alias> [--secret <name>] [--field <jsonpath>] [--manager <name>]
#
# Recovers an MstrEnvironment stuck in `OPERATOR_ERROR` due to a Server-Side Apply
# FieldManagerConflict. Symptoms in `.status.errorMessage`:
#
#   Failure executing: PATCH at: .../secrets/<name>?fieldManager=fabric8.
#   Apply failed with 1 conflict: conflict with "<other-manager>" using v1: .data.<field>
#
# Root cause: a previous `kubectl patch` (or `kubectl edit`) on the secret created
# a non-Apply field manager that owns a field the operator wants to re-apply with
# `--server-side`. The webhook then blocks every spec change to the env because
# `controllerState=OPERATOR_ERROR`, leaving the env wedged.
#
# Fix:
#   1. Strip the offending manager from the secret's `metadata.managedFields`
#      (so the operator's next Apply re-acquires ownership cleanly).
#   2. Reset the env's `.status` (subresource patch) using the operator-compatible
#      field manager so the admission webhook stops blocking spec changes. The
#      operator will overwrite the status with real values on its next reconcile.
#
# Defaults match the AI-service-config conflict we hit in u6btx; override with flags
# if a different secret or field is implicated.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"

DEFAULT_SECRET="mstr-env-rtbin-ai-service-config"
DEFAULT_MANAGER="kubectl-patch"

usage() {
  cat <<EOF
Usage: clear-operator-error.sh <namespace|alias> [options]

Options:
  --secret <name>    Secret holding the conflicting field
                     (default: $DEFAULT_SECRET)
  --manager <name>   Stale field manager to remove
                     (default: $DEFAULT_MANAGER)
  -h, --help         Show this message

Examples:
  clear-operator-error.sh u6btx
  clear-operator-error.sh pq2sm --secret mstr-env-rtbin-some-other --manager kubectl-edit
EOF
  exit 1
}

main() {
  local ns_input="" secret="$DEFAULT_SECRET" manager="$DEFAULT_MANAGER"
  while [[ $# -gt 0 ]]; do
    case "$1" in
      -h|--help)  usage ;;
      --secret)   secret="${2:?--secret requires a value}"; shift 2 ;;
      --manager)  manager="${2:?--manager requires a value}"; shift 2 ;;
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

  echo "Namespace: $ns"
  echo "Secret:    $secret"
  echo "Manager:   $manager (will be removed)"
  echo

  # ---- 1. Strip stale manager from secret.metadata.managedFields ---------------
  if ! kubectl get secret "$secret" -n "$ns" >/dev/null 2>&1; then
    echo "Warning: secret $secret not found — skipping field-manager cleanup."
  else
    local before
    before=$(mktemp)
    kubectl get secret "$secret" -n "$ns" --show-managed-fields -o json > "$before"
    echo "Managers before:"
    python3 -c "import sys,json;[print(' ',m['manager'],m['operation'],m.get('time')) for m in json.load(open('$before'))['metadata'].get('managedFields',[])]"

    local cleaned
    cleaned=$(mktemp)
    python3 - "$before" "$cleaned" "$manager" <<'PY'
import json, sys
infile, outfile, mgr = sys.argv[1], sys.argv[2], sys.argv[3]
d = json.load(open(infile))
d['metadata']['managedFields'] = [
    m for m in d['metadata'].get('managedFields', [])
    if m.get('manager') != mgr
]
json.dump(d, open(outfile, 'w'))
PY
    kubectl replace -f "$cleaned" >/dev/null
    echo "Replaced. Managers after:"
    kubectl get secret "$secret" -n "$ns" --show-managed-fields -o json \
      | python3 -c "import sys,json;[print(' ',m['manager'],m['operation'],m.get('time')) for m in json.load(sys.stdin)['metadata'].get('managedFields',[])]"
    rm -f "$before" "$cleaned"
  fi
  echo

  # ---- 2. Reset env .status so webhook stops blocking spec edits --------------
  local now
  now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  echo "Resetting mstrenvironment .status to RUNNING/COMPLETED ..."
  kubectl patch mstrenvironment "$cr_name" -n "$ns" \
    --field-manager=fabric8-kubernetes-client \
    --subresource status --type=merge -p "{
    \"status\": {
      \"controllerState\": \"RUNNING\",
      \"environmentStatus\": \"RUNNING\",
      \"errorMessage\": \"\",
      \"actionStatus\": {
        \"action\": \"UPDATE\",
        \"status\": \"COMPLETED\",
        \"message\": \"Cleared by clear-operator-error.sh after resolving $manager conflict on $secret\",
        \"startTime\": \"$now\",
        \"endTime\": \"$now\"
      }
    }
  }"
  echo

  echo "Status now:"
  kubectl get mstrenvironment "$cr_name" -n "$ns" \
    -o custom-columns=NAME:.metadata.name,ENV:.status.environmentStatus,CTRL:.status.controllerState,ACTION:.status.actionStatus.status,GEN:.metadata.generation,INSTGEN:.status.installedGeneration
  echo

  # ---- 3. Verify operator actually resumes reconciling ------------------------
  # CR-side state can look clean while the mstr-operator pod still holds an
  # in-memory "unrecoverable" verdict for this CR.uid. That guard surfaces only
  # as recurring `NoUpdate ... can not be recovered` events. If we see it, no
  # further CR-side patch helps — the operator pod must be restarted.
  local cr_uid
  cr_uid=$(kubectl get mstrenvironment "$cr_name" -n "$ns" -o jsonpath='{.metadata.uid}' 2>/dev/null || true)
  if [[ -z "$cr_uid" ]]; then
    echo "NOTE: could not read CR uid; skipping post-fix verification."
    echo "Next: re-apply your spec change."
    return 0
  fi

  echo "Verifying operator reconcile (up to 90s)..."
  local deadline=$((SECONDS + 90))
  local found=0
  while (( SECONDS < deadline )); do
    if kubectl get events -n "$ns" --field-selector "involvedObject.uid=$cr_uid" \
          --sort-by=.lastTimestamp -o jsonpath='{range .items[*]}{.message}{"\n"}{end}' 2>/dev/null \
          | tail -10 | grep -q "can not be recovered"; then
      found=1; break
    fi
    sleep 5
  done

  if (( found == 1 )); then
    cat >&2 <<EOF

---------------------------------------------------------------------
WARNING: operator emitting "can not be recovered" events for this CR.

CR-side recovery succeeded, but the mstr-operator pod has cached an
unrecoverable verdict for this CR (uid=$cr_uid). status patches and
re-applies will not clear this — the operator pod must be restarted.

This requires a CLUSTER-ADMIN kubeconfig (this skill's per-namespace
kubeconfig cannot list cross-namespace resources). From an admin context:

  kubectl get deploy -A | grep -i mstr-operator
  kubectl rollout restart deploy/<mstr-operator-deploy> -n <operator-ns>

Note: restart is global — affects every MstrEnvironment the operator
manages. Coordinate with anyone mid-upgrade. After the new operator pod
is Ready, re-run your spec change.

See: skills/eks-env/references/debug.md#operator-stuck-in-unrecoverable-cache
---------------------------------------------------------------------
EOF
    exit 2
  fi

  echo "OK: no 'can not be recovered' events in last 90s."
  echo
  echo "Next: re-apply your spec change. The operator's next reconcile will use"
  echo "      Server-Side Apply against the cleaned secret without conflict."
}

main "$@"
