#!/usr/bin/env bash
# restore-sap-bw.sh <namespace> [--sap-driver-dir <path>]
#
# Re-patches the iserver container after a pod restart or upgrade:
#   1. Copies libsapjco3.so from PVC (ContainerState) to image FS
#      Falls back to local --sap-driver-dir if not yet in PVC.
#   2. Appends sapms entries to /etc/services if missing
#   3. Deletes the iserver pod so it restarts with the native library loaded
#
# What persists in PVC (ContainerState) — NO action needed after upgrade:
#   - sapjco3.jar    → /opt/mstr/ContainerState/iServer/customized_drivers/sapjco3.jar
#   - libsapjco3.so  → /opt/mstr/ContainerState/iServer/customized_drivers/libsapjco3.so
#   - MSIReg.reg     → /opt/mstr/ContainerState/iServer/MSIReg.reg (JCO Ver.3 classpath)
#   - services       → /opt/mstr/ContainerState/iServer/services (backup copy)
#
# What lives on image FS — MUST re-patch after every pod replacement:
#   - libsapjco3.so → /opt/mstr/MicroStrategy/install/lib/
#   - /etc/services → sapms entries
#
# Idempotent: safe to run multiple times.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="/Users/xuyin/Documents/Repository/eks"
DEFAULT_SAP_DRIVER_DIR="/Users/xuyin/Documents/Repository/sap-driver"

PVC_LIB_SO="/opt/mstr/ContainerState/iServer/customized_drivers/libsapjco3.so"
IMAGE_LIB_DIR="/opt/mstr/MicroStrategy/install/lib"

restore_sap_bw() {
  local ns
  ns=$(resolve_ns "${1:?Usage: restore-sap-bw.sh <namespace> [--sap-driver-dir <path>]}") || return 1
  shift

  local sap_driver_dir="$DEFAULT_SAP_DRIVER_DIR"
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --sap-driver-dir) sap_driver_dir="${2:?--sap-driver-dir requires a value}"; shift 2 ;;
      *) echo "Unknown option: $1" >&2; return 1 ;;
    esac
  done

  local kubeconfig="$EKS_DIR/$ns.kubeconfig"
  if [[ ! -f "$kubeconfig" ]]; then echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; fi

  echo "[$ns] Finding iserver pod ..."
  local pod
  pod=$(KUBECONFIG="$kubeconfig" kubectl get pods -n "$ns" -o name 2>/dev/null | grep 'iserver-0' | sed 's|pod/||')
  if [[ -z "$pod" ]]; then echo "Error: iserver pod not found in $ns" >&2; return 1; fi

  local ctr
  ctr=$(KUBECONFIG="$kubeconfig" kubectl get pod "$pod" -n "$ns" -o jsonpath='{.spec.containers[0].name}')
  echo "[$ns] pod=$pod  container=$ctr"

  # Check if libsapjco3.so is already in PVC (preferred source — no local file needed)
  local pvc_has_lib
  pvc_has_lib=$(KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- \
    test -f "$PVC_LIB_SO" && echo "yes" || echo "no" 2>/dev/null) || pvc_has_lib="no"

  if [[ "$pvc_has_lib" == "yes" ]]; then
    echo "[$ns] Copying libsapjco3.so from PVC → image FS ..."
    KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- \
      cp "$PVC_LIB_SO" "$IMAGE_LIB_DIR/libsapjco3.so"
  else
    echo "[$ns] libsapjco3.so not in PVC — copying from local $sap_driver_dir ..."
    local lib_so="$sap_driver_dir/libsapjco3.so"
    if [[ ! -f "$lib_so" ]]; then
      echo "Error: libsapjco3.so not found at $lib_so" >&2
      echo "Provide the correct path with --sap-driver-dir <path>" >&2
      return 1
    fi
    # Copy to PVC first (so future restores are self-contained)
    echo "[$ns] Persisting libsapjco3.so to PVC ..."
    KUBECONFIG="$kubeconfig" kubectl cp "$lib_so" \
      "$ns/$pod:/opt/mstr/ContainerState/iServer/customized_drivers/libsapjco3.so" -c "$ctr"
    # Copy to image FS
    KUBECONFIG="$kubeconfig" kubectl cp "$lib_so" \
      "$ns/$pod:/opt/mstr/MicroStrategy/install/lib/libsapjco3.so" -c "$ctr"
  fi

  echo "[$ns] Patching /etc/services with sapms entries ..."
  KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- bash -c '
    if grep -q "sapmsB6Z" /etc/services; then
      echo "  sapms entries already present — skipping"
    else
      cat >> /etc/services << "SAPEOF"
sapmsB6Z        3681/tcp                        #For the SAP BW Java Connector
sapmsS8R        3625/tcp                        #For the SAP BW Java Connector
sapmsE6Z        3681/tcp                        #For the SAP BW Java Connector
SAPEOF
      echo "  sapms entries added"
    fi
  '

  echo "[$ns] Restarting iserver pod to load libsapjco3.so ..."
  KUBECONFIG="$kubeconfig" kubectl delete pod "$pod" -n "$ns"

  echo "[$ns] Waiting for new iserver pod to become Ready (timeout 5 min) ..."
  local timeout=300 elapsed=0
  while [[ $elapsed -lt $timeout ]]; do
    local new_pod
    new_pod=$(KUBECONFIG="$kubeconfig" kubectl get pods -n "$ns" -o name 2>/dev/null | grep 'iserver-0' | sed 's|pod/||' || true)
    if [[ -n "$new_pod" ]]; then
      local ready
      ready=$(KUBECONFIG="$kubeconfig" kubectl get pod "$new_pod" -n "$ns" \
        -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null || echo "")
      if [[ "$ready" == "True" ]]; then
        echo "[$ns] iserver pod ready after ${elapsed}s."
        break
      fi
    fi
    echo "  waiting ... (${elapsed}s)"
    sleep 10
    elapsed=$((elapsed + 10))
  done

  if [[ $elapsed -ge $timeout ]]; then
    echo "Warning: timed out waiting for iserver pod Ready. Check manually:" >&2
    echo "  export KUBECONFIG=$kubeconfig" >&2
    echo "  kubectl get pod -n $ns | grep iserver" >&2
  fi

  echo ""
  echo "[$ns] SAP BW driver restored successfully."
  echo "  libsapjco3.so : /opt/mstr/MicroStrategy/install/lib/libsapjco3.so"
  echo "  sapms entries : active in /etc/services"
  echo "  sapjco3.jar   : persists in ContainerState — no action needed"
  echo "  MSIReg.reg    : persists in ContainerState — no action needed"
}

restore_sap_bw "$@"
