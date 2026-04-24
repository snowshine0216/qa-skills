#!/usr/bin/env bash
# expose-nodeport.sh — create (or refresh) NodePort services for iserver and
# repository, then save node IP and NodePort values to /Users/xuyin/Documents/Repository/eks/.env
#
# Usage:
#   bash skills/eks-env/scripts/expose-nodeport.sh <alias>
#   alias: u6btx | pq2sm
#
# Idempotent — uses kubectl apply. Safe to re-run after upgrades or pod rescheduling.

set -euo pipefail

EKS_DIR="/Users/xuyin/Documents/Repository/eks"
ENV_FILE="${EKS_DIR}/.env"

# ── resolve alias ─────────────────────────────────────────────────────────────
ALIAS="${1:-}"
case "$ALIAS" in
  u6btx|env-ar1sr7v6ys5jhq96)
    NS="env-ar1sr7v6ys5jhq96"
    KUBECONFIG="${EKS_DIR}/env-ar1sr7v6ys5jhq96.kubeconfig"
    PREFIX="mstr-env-rtbin"
    ISERVER_POD="mstr-env-rtbin-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_AR1"
    ;;
  pq2sm|env-h3j8i7mvvjo85j7g)
    NS="env-h3j8i7mvvjo85j7g"
    KUBECONFIG="${EKS_DIR}/env-h3j8i7mvvjo85j7g.kubeconfig"
    PREFIX="mstr-env-0gcea"
    ISERVER_POD="mstr-env-0gcea-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_H3J"
    ;;
  v85h4|env-mdhjqg9uxfde763c)
    NS="env-mdhjqg9uxfde763c"
    KUBECONFIG="${EKS_DIR}/env-mdhjqg9uxfde763c.kubeconfig"
    PREFIX="mstr-env-nt3pv"
    ISERVER_POD="mstr-env-nt3pv-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_MDH"
    ;;
  *)
    echo "Usage: $0 <u6btx|pq2sm|v85h4>"
    echo "       $0 u6btx    # env-ar1sr7v6ys5jhq96"
    echo "       $0 pq2sm    # env-h3j8i7mvvjo85j7g"
    echo "       $0 v85h4    # env-mdhjqg9uxfde763c"
    exit 1
    ;;
esac

export KUBECONFIG

# ── apply NodePort services ────────────────────────────────────────────────────
echo "[expose-nodeport] Applying NodePort services in ${NS} ..."

kubectl apply -f - <<EOF
apiVersion: v1
kind: Service
metadata:
  name: ${ISERVER_SVC_NP}
  namespace: ${NS}
spec:
  type: NodePort
  selector:
    statefulset.kubernetes.io/pod-name: ${ISERVER_POD}
  ports:
    - name: iserver
      port: 34952
      targetPort: 34952
    - name: iserver-admin
      port: 34962
      targetPort: 34962
---
apiVersion: v1
kind: Service
metadata:
  name: ${REPO_SVC_NP}
  namespace: ${NS}
spec:
  type: NodePort
  selector:
    app: ${PREFIX}-repository
  ports:
    - name: postgres
      port: 5432
      targetPort: 5432
EOF

# ── read assigned NodePorts and node IP ───────────────────────────────────────
ISERVER_NODEPORT=$(kubectl get svc "${ISERVER_SVC_NP}" -n "${NS}" \
  -o jsonpath='{.spec.ports[?(@.name=="iserver")].nodePort}')
ISERVER_ADMIN_NODEPORT=$(kubectl get svc "${ISERVER_SVC_NP}" -n "${NS}" \
  -o jsonpath='{.spec.ports[?(@.name=="iserver-admin")].nodePort}')
REPO_NODEPORT=$(kubectl get svc "${REPO_SVC_NP}" -n "${NS}" \
  -o jsonpath='{.spec.ports[0].nodePort}')
NODE_IP=$(kubectl get pod "${ISERVER_POD}" -n "${NS}" \
  -o jsonpath='{.status.hostIP}')

echo "[expose-nodeport] ${ALIAS}: node=${NODE_IP}  iserver=${ISERVER_NODEPORT}  iserver-admin=${ISERVER_ADMIN_NODEPORT}  repository=${REPO_NODEPORT}"

# ── update .env ───────────────────────────────────────────────────────────────
# Upsert each key: replace existing line or append if absent.
upsert_env() {
  local key="$1" val="$2"
  if grep -q "^${key}=" "${ENV_FILE}" 2>/dev/null; then
    sed -i '' "s|^${key}=.*|${key}=${val}|" "${ENV_FILE}"
  else
    echo "${key}=${val}" >> "${ENV_FILE}"
  fi
}

upsert_env "${ENV_KEY_PREFIX}_NODE_IP"                  "${NODE_IP}"
upsert_env "${ENV_KEY_PREFIX}_ISERVER_NODEPORT"         "${ISERVER_NODEPORT}"
upsert_env "${ENV_KEY_PREFIX}_ISERVER_ADMIN_NODEPORT"   "${ISERVER_ADMIN_NODEPORT}"
upsert_env "${ENV_KEY_PREFIX}_REPOSITORY_NODEPORT"      "${REPO_NODEPORT}"

echo "[expose-nodeport] Updated ${ENV_FILE}"
echo "  ${ENV_KEY_PREFIX}_NODE_IP=${NODE_IP}"
echo "  ${ENV_KEY_PREFIX}_ISERVER_NODEPORT=${ISERVER_NODEPORT}"
echo "  ${ENV_KEY_PREFIX}_ISERVER_ADMIN_NODEPORT=${ISERVER_ADMIN_NODEPORT}"
echo "  ${ENV_KEY_PREFIX}_REPOSITORY_NODEPORT=${REPO_NODEPORT}"
