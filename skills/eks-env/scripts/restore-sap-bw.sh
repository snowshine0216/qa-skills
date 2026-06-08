#!/usr/bin/env bash
# restore-sap-bw.sh <namespace> [--sap-driver-dir <path>]
#
# Re-applies SAP BW driver config after an iserver pod restart or upgrade.
#
# Two classes of state have to be handled, and the ORDER matters:
#
#   A. Image-FS bits — wiped on EVERY pod replacement, must be re-staged:
#        - libsapjco3.so  -> /opt/mstr/MicroStrategy/install/lib/
#        - /etc/services  -> sapms protocol entries
#
#   B. The JCO classpath in MSIReg.reg must point at the PVC-resident custom
#      sapjco3.jar. There are THREE MSIReg.reg copies and the server does NOT
#      read the one the old setup edited (ContainerState/iServer/MSIReg.reg):
#        - per-pod : /opt/mstr/ContainerState/iServer/<pod>/MSIReg.reg   (PVC — the "MS<pod>" dir)
#        - template: /opt/mstr/ContainerState/iServer/MSIReg.reg.template (PVC — regen source)
#        - workdir : /opt/mstr/MicroStrategy/MSIReg.reg                  (image-FS — what MSTRSvr loads)
#      The workdir copy is REGENERATED from the per-pod copy + template on every
#      pod start, so the DURABLE fix is to patch those two PVC-resident sources.
#      MSTRSvr loads the registry into memory at startup, so a classpath change
#      only takes effect after a restart.
#
# Why the custom jar at all: the image bundles its own sapjco3.jar (a newer JCo
# build) in install/jar; if that one loads, its native-version requirement can
# exceed the libsapjco3.so you staged ("Native library sapjco3 is too old").
# Pointing the classpath at customized_drivers/sapjco3.jar keeps the jar and the
# .so on the same JCo version. We rewrite EVERY install/jar/sapjco3.jar ref
# (the JCO "Additional ClassPath" key AND the JDBCBridge base classpath) so the
# image jar can never win on the classpath.
# Ref: "How to Connect to SAP BW in Container" (TPAC 5365923851).
#
# Flow:
#   1. ensure sapjco3.jar + libsapjco3.so are on the PVC (copy from local if missing)
#   2. repoint install/jar/sapjco3.jar -> customized_drivers/sapjco3.jar in the
#      per-pod + template MSIReg (idempotent; the workdir regenerates from these)
#   3. if the workdir copy MSTRSvr loaded is still stale -> restart to reload
#   4. re-stage image-FS bits on the (current/restarted) pod: .so + /etc/services
#   5. verify
#
# Idempotent: safe to run repeatedly.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="/Users/xuyin/Documents/Repository/eks"
DEFAULT_SAP_DRIVER_DIR="/Users/xuyin/Documents/Repository/sap-driver"

CUSTOM_DRV="/opt/mstr/ContainerState/iServer/customized_drivers"
IMAGE_LIB_DIR="/opt/mstr/MicroStrategy/install/lib"
DEFAULT_JAR_PATH="/opt/mstr/MicroStrategy/install/jar/sapjco3.jar"
CUSTOM_JAR_PATH="$CUSTOM_DRV/sapjco3.jar"
WORKDIR_REG="/opt/mstr/MicroStrategy/MSIReg.reg"
TEMPLATE_REG="/opt/mstr/ContainerState/iServer/MSIReg.reg.template"

ensure_pvc_file() {
  local kubeconfig="$1" ns="$2" pod="$3" ctr="$4" dest="$5" src="$6" label="$7"
  if kubectl --kubeconfig "$kubeconfig" -n "$ns" exec "$pod" -c "$ctr" -- test -f "$dest" 2>/dev/null; then
    return 0
  fi
  [[ -f "$src" ]] || { echo "Error: $label not in PVC and not found locally at $src" >&2; echo "  pass --sap-driver-dir <path>" >&2; return 1; }
  echo "[$ns] Staging $label to PVC from $src ..."
  kubectl --kubeconfig "$kubeconfig" -n "$ns" cp "$src" "$ns/$pod:$dest" -c "$ctr"
}

wait_pod_ready() {
  local kubeconfig="$1" ns="$2" timeout=300 elapsed=0 new_pod ready
  echo "[$ns] Waiting for iserver pod Ready (timeout 5 min) ..."
  while [[ $elapsed -lt $timeout ]]; do
    new_pod=$(kubectl --kubeconfig "$kubeconfig" -n "$ns" get pods -o name 2>/dev/null | grep 'iserver-0' | sed 's|pod/||' || true)
    if [[ -n "$new_pod" ]]; then
      ready=$(kubectl --kubeconfig "$kubeconfig" -n "$ns" get pod "$new_pod" -o jsonpath='{.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null || echo "")
      [[ "$ready" == "True" ]] && { echo "[$ns] iserver ready after ${elapsed}s."; return 0; }
    fi
    sleep 10; elapsed=$((elapsed + 10))
  done
  echo "Warning: timed out waiting for iserver Ready. Check: kubectl get pod -n $ns | grep iserver" >&2
}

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
  [[ -f "$kubeconfig" ]] || { echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; }

  echo "[$ns] Finding iserver pod ..."
  local pod ctr
  pod=$(kubectl --kubeconfig "$kubeconfig" -n "$ns" get pods -o name 2>/dev/null | grep 'iserver-0' | sed 's|pod/||')
  [[ -n "$pod" ]] || { echo "Error: iserver pod not found in $ns" >&2; return 1; }
  ctr=$(kubectl --kubeconfig "$kubeconfig" -n "$ns" get pod "$pod" -o jsonpath='{.spec.containers[0].name}')
  echo "[$ns] pod=$pod  container=$ctr"
  local perpod_reg="/opt/mstr/ContainerState/iServer/$pod/MSIReg.reg"

  # 1. ensure PVC has sapjco3.jar + libsapjco3.so ------------------------------
  ensure_pvc_file "$kubeconfig" "$ns" "$pod" "$ctr" "$CUSTOM_JAR_PATH"        "$sap_driver_dir/sapjco3.jar"   "sapjco3.jar"
  ensure_pvc_file "$kubeconfig" "$ns" "$pod" "$ctr" "$CUSTOM_DRV/libsapjco3.so" "$sap_driver_dir/libsapjco3.so" "libsapjco3.so"

  # 2. repoint the JCO classpath in the PERSISTENT MSIReg sources --------------
  echo "[$ns] Pointing MSIReg sapjco3.jar refs at custom jar (per-pod + template) ..."
  local f
  for f in "$perpod_reg" "$TEMPLATE_REG"; do
    kubectl --kubeconfig "$kubeconfig" -n "$ns" exec "$pod" -c "$ctr" -- bash -c "
      [ -f '$f' ] || exit 0
      grep -q '$DEFAULT_JAR_PATH' '$f' || exit 0
      cp '$f' '$f.bak-sap'
      sed -i 's|$DEFAULT_JAR_PATH|$CUSTOM_JAR_PATH|g' '$f'
    " || true
  done

  # 3. reload the registry if the loaded (workdir) copy is still stale ---------
  local stale="no"
  if kubectl --kubeconfig "$kubeconfig" -n "$ns" exec "$pod" -c "$ctr" -- grep -q "$DEFAULT_JAR_PATH" "$WORKDIR_REG" 2>/dev/null; then
    stale="yes"
  fi
  if [[ "$stale" == "yes" ]]; then
    echo "[$ns] Loaded registry still points at the default jar — restarting iserver to reload ..."
    kubectl --kubeconfig "$kubeconfig" -n "$ns" delete pod "$pod"
    wait_pod_ready "$kubeconfig" "$ns"
    pod=$(kubectl --kubeconfig "$kubeconfig" -n "$ns" get pods -o name 2>/dev/null | grep 'iserver-0' | sed 's|pod/||')
    ctr=$(kubectl --kubeconfig "$kubeconfig" -n "$ns" get pod "$pod" -o jsonpath='{.spec.containers[0].name}')
  else
    echo "[$ns] Loaded registry already points at the custom jar — no restart needed."
  fi

  # 4. re-stage image-FS bits on the CURRENT pod (wiped by any restart) --------
  echo "[$ns] Copying libsapjco3.so from PVC -> image FS ..."
  kubectl --kubeconfig "$kubeconfig" -n "$ns" exec "$pod" -c "$ctr" -- cp "$CUSTOM_DRV/libsapjco3.so" "$IMAGE_LIB_DIR/libsapjco3.so"
  echo "[$ns] Patching /etc/services with sapms entries ..."
  kubectl --kubeconfig "$kubeconfig" -n "$ns" exec "$pod" -c "$ctr" -- bash -c '
    grep -q "sapmsB6Z" /etc/services && { echo "  already present"; exit 0; }
    cat >> /etc/services << "SAPEOF"
sapmsB6Z        3681/tcp                        #For the SAP BW Java Connector
sapmsS8R        3625/tcp                        #For the SAP BW Java Connector
sapmsE6Z        3681/tcp                        #For the SAP BW Java Connector
SAPEOF
    echo "  sapms entries added"
  '

  # 5. verify ------------------------------------------------------------------
  echo ""
  echo "[$ns] SAP BW driver restored. Live state:"
  kubectl --kubeconfig "$kubeconfig" -n "$ns" exec "$pod" -c "$ctr" -- sh -c "
    echo \"  JCO classpath : \$(grep -A1 'JCO Ver.3' $WORKDIR_REG | grep -o 'customized_drivers/sapjco3.jar\|install/jar/sapjco3.jar')\"
    echo \"  native .so    : \$(test -f $IMAGE_LIB_DIR/libsapjco3.so && echo present || echo MISSING)\"
    echo \"  sapms entries : \$(grep -c sapms /etc/services)\"
  " || true
  echo "  Re-run the SAP BW report to confirm the connection resolves."
}

restore_sap_bw "$@"
