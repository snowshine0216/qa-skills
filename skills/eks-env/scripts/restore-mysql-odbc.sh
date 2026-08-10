#!/usr/bin/env bash
# restore-mysql-odbc.sh <namespace>
#
# Patches odbcinst.ini in the iserver container to use the PVC-backed MySQL ODBC 8.0 driver.
# Must be run after every pod restart or upgrade — odbcinst.ini lives on the image FS (not PVC)
# and reverts to the default path after each pod replacement.
#
# Idempotent: safe to run multiple times.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/resolve-ns.sh"
EKS_DIR="${EKS_DIR:-/Users/xuyin/Documents/Repository/eks}"

restore_mysql_odbc() {
  local ns
  ns=$(resolve_ns "${1:?Usage: restore-mysql-odbc.sh <namespace>}") || return 1

  local kubeconfig="$EKS_DIR/$ns.kubeconfig"
  if [[ ! -f "$kubeconfig" ]]; then echo "Error: kubeconfig not found: $kubeconfig" >&2; return 1; fi

  echo "[$ns] Finding iserver pod ..."
  local pod
  pod=$(KUBECONFIG="$kubeconfig" kubectl get pods -n "$ns" -o name 2>/dev/null | grep 'iserver-0' | sed 's|pod/||')
  if [[ -z "$pod" ]]; then echo "Error: iserver pod not found in $ns" >&2; return 1; fi

  local ctr
  ctr=$(KUBECONFIG="$kubeconfig" kubectl get pod "$pod" -n "$ns" -o jsonpath='{.spec.containers[0].name}')
  echo "[$ns] pod=$pod  container=$ctr"

  # Verify driver files exist in PVC
  if ! KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- \
      test -f /opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so 2>/dev/null; then
    echo "Error: MySQL 8.0 driver not found at /opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so" >&2
    echo "Run Step 1 from references/mysql-odbc.md to install the driver first." >&2
    return 1
  fi

  echo "[$ns] Patching odbcinst.ini ..."
  KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- \
    sed -i 's#/opt/mstr/MicroStrategy/drivers/odbc/mysql/libmyodbc8w.so#/opt/mstr/ContainerState/mysql/mysqlODBC/lib/libmyodbc8w.so#g' \
    /opt/mstr/MicroStrategy/odbcinst.ini

  echo "[$ns] Verifying patch ..."
  KUBECONFIG="$kubeconfig" kubectl exec -n "$ns" "$pod" -c "$ctr" -- \
    grep -A2 '\[MySQL ODBC 8.0 Unicode Driver\]' /opt/mstr/MicroStrategy/odbcinst.ini

  echo "[$ns] MySQL ODBC 8.0 driver restored successfully."
}

restore_mysql_odbc "$@"
