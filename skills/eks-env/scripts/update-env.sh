#!/usr/bin/env bash
# update-env.sh <namespace> [--version <microstrategyVersion>] [--revision <internalRevision>] [--restore-mysql]
#
# Updates an MstrEnvironment and applies it. Uses $EKS_DIR/<ns>.yaml when that
# manifest exists; otherwise patches the live CR directly.
#   Cross-version upgrade:         --version 26.06
#   Same-version upgrade:          --revision 2   (increments internalRevision)
#   With MySQL ODBC auto-restore:  add --restore-mysql (waits for RUNNING then patches odbcinst.ini)
#   With SAP BW auto-restore:      add --restore-sap   (waits for RUNNING then re-copies libsapjco3.so + restarts pod)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"

usage() {
  echo "Usage: update-env.sh <namespace> [--version <version>] [--revision <revision>] [--restore-mysql] [--restore-sap]"
  echo ""
  echo "  --version        Set a new microstrategyVersion (cross-version upgrade)"
  echo "  --revision       Set internalRevision (same-version upgrade, e.g. new Operator build)"
  echo "  --restore-mysql  After upgrade, wait for RUNNING then re-patch odbcinst.ini"
  echo "                   (needed whenever the iserver pod is replaced)"
  echo "  --restore-sap    After upgrade, wait for RUNNING then re-copy libsapjco3.so + restart iserver pod"
  echo "                   (needed for envs using SAP BW, e.g. u6btx)"
  echo ""
  echo "Examples:"
  echo "  update-env.sh env-ar1sr7v6ys5jhq96 --version 26.06"
  echo "  update-env.sh env-ar1sr7v6ys5jhq96 --revision 2"
  echo "  update-env.sh pq2sm --revision 4 --restore-mysql"
  echo "  update-env.sh u6btx --revision 2 --restore-sap"
  exit 1
}

update_env() {
  local ns
  ns=$(resolve_ns "${1:?$(usage)}") || return 1
  shift

  local new_version="" new_revision="" restore_mysql=0 restore_sap=0

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --version)       new_version="${2:?--version requires a value}";  shift 2 ;;
      --revision)      new_revision="${2:?--revision requires a value}"; shift 2 ;;
      --restore-mysql) restore_mysql=1; shift ;;
      --restore-sap)   restore_sap=1;   shift ;;
      *) echo "Unknown option: $1" >&2; usage ;;
    esac
  done

  if [[ -z "$new_version" && -z "$new_revision" ]]; then
    echo "Error: provide at least --version or --revision" >&2
    usage
  fi

  local yaml="$EKS_DIR/$ns.yaml"
  local kubeconfig="$EKS_DIR/$ns.kubeconfig"

  if [[ ! -f "$kubeconfig" ]]; then echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; fi

  # The CR name is derived, never assumed equal to the namespace — 45 of 76 envs
  # name it something else (osk33 -> mci-osk33-dev). See resolve-ns.sh.
  # Resolved lazily: the YAML path must stay usable for re-creating a CR that
  # does not exist yet, so it resolves AFTER the apply instead of before.
  local cr_name=""

  if [[ -f "$yaml" ]]; then
    # Apply version change
    if [[ -n "$new_version" ]]; then
      sed -i '' "s|microstrategyVersion:.*|microstrategyVersion: \"$new_version\"|" "$yaml"
      echo "Set microstrategyVersion = $new_version"
    fi

    # Apply internalRevision change (add if missing, update if present)
    if [[ -n "$new_revision" ]]; then
      if grep -q "internalRevision:" "$yaml"; then
        sed -i '' "s|internalRevision:.*|internalRevision: \"$new_revision\"|" "$yaml"
      else
        sed -i '' "s|microstrategyVersion:.*|&\n  internalRevision: \"$new_revision\"|" "$yaml"
      fi
      echo "Set internalRevision = $new_revision"
    fi

    echo "Applying $yaml ..."
    KUBECONFIG="$kubeconfig" kubectl apply -f "$yaml"
  else
    # No local manifest for this env. Previously a hard error, which made
    # `eks-update` unusable on every env created outside this repo (osk33).
    # Patch the live CR instead — narrower than an apply, and it cannot lose the
    # resource-version race that a full `kubectl apply` can.
    # --field-manager=fabric8-kubernetes-client reuses the operator's own
    # manager, so this does not leave a stale `kubectl-patch` entry in
    # managedFields and trip the FieldManagerConflict cascade.
    cr_name=$(KUBECONFIG="$kubeconfig" resolve_cr_name "$ns") || return 1
    echo "No local manifest at $yaml — patching the live CR $cr_name instead."
    # Built with jq, not string concatenation: a value containing a quote would
    # otherwise inject arbitrary keys into the spec patch.
    local patch
    patch=$(jq -nc \
      --arg version "$new_version" \
      --arg revision "$new_revision" \
      '{spec: ({}
         + (if $version  != "" then {microstrategyVersion: $version}  else {} end)
         + (if $revision != "" then {internalRevision:     $revision} else {} end))}')
    echo "Patching spec: $patch"
    KUBECONFIG="$kubeconfig" kubectl patch mstrenvironment "$cr_name" -n "$ns" \
      --field-manager=fabric8-kubernetes-client \
      --type=merge --patch "$patch"
  fi

  # The YAML path resolves here, after the apply, so it also works when the
  # manifest just created the CR.
  if [[ -z "$cr_name" ]]; then
    cr_name=$(KUBECONFIG="$kubeconfig" resolve_cr_name "$ns") || return 1
  fi
  echo ""

  if [[ "$restore_mysql" -eq 1 || "$restore_sap" -eq 1 ]]; then
    echo "Waiting for $ns to reach RUNNING (timeout 10 min) ..."
    local timeout=600 elapsed=0
    while [[ $elapsed -lt $timeout ]]; do
      local phase
      # .status.environmentStatus, NOT .status.phase — MstrEnvironment has no
      # `phase` field (that is a Pod field), so the old jsonpath always returned
      # empty and this loop could only ever time out, defeating --restore-mysql
      # and --restore-sap entirely.
      phase=$(KUBECONFIG="$kubeconfig" kubectl get mstrenvironment "$cr_name" -n "$ns" \
        -o jsonpath='{.status.environmentStatus}' 2>/dev/null || echo "")
      if [[ "$phase" == "RUNNING" ]]; then
        echo "Environment reached RUNNING after ${elapsed}s."
        break
      fi
      echo "  status=${phase:-unknown} (${elapsed}s elapsed) ..."
      sleep 15
      elapsed=$((elapsed + 15))
    done

    if [[ $elapsed -ge $timeout ]]; then
      echo "Timed out waiting for RUNNING. Restore manually:" >&2
      [[ "$restore_mysql" -eq 1 ]] && echo "  bash $SCRIPT_DIR/restore-mysql-odbc.sh $ns" >&2
      [[ "$restore_sap"   -eq 1 ]] && echo "  bash $SCRIPT_DIR/restore-sap-bw.sh $ns" >&2
      return 1
    fi

    if [[ "$restore_mysql" -eq 1 ]]; then
      echo "Restoring MySQL ODBC config ..."
      bash "$SCRIPT_DIR/restore-mysql-odbc.sh" "$ns"
    fi

    if [[ "$restore_sap" -eq 1 ]]; then
      echo "Restoring SAP BW driver (libsapjco3.so + /etc/services) ..."
      bash "$SCRIPT_DIR/restore-sap-bw.sh" "$ns"
    fi
  else
    echo "Monitor status:"
    echo "  export KUBECONFIG=$kubeconfig"
    echo "  kubectl get mstrenvironment $cr_name -n $ns -w"
    echo ""
    echo "Tip: re-run with --restore-mysql / --restore-sap to auto-restore drivers after upgrade:"
    echo "  bash $SCRIPT_DIR/update-env.sh $ns ${new_version:+--version $new_version }${new_revision:+--revision $new_revision }--restore-mysql"
    echo "  bash $SCRIPT_DIR/update-env.sh $ns ${new_version:+--version $new_version }${new_revision:+--revision $new_revision }--restore-sap"
  fi
}

update_env "$@"
