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
  jlonq|env-o0glv9rywnajqv7i)
    NS="env-o0glv9rywnajqv7i"
    KUBECONFIG="${EKS_DIR}/env-o0glv9rywnajqv7i.kubeconfig"
    PREFIX="mstr-env-xyd9e"
    ISERVER_POD="mstr-env-xyd9e-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_O0G"
    ;;
  pkb3f|env-8s08da361qq2jqje)
    NS="env-8s08da361qq2jqje"
    KUBECONFIG="${EKS_DIR}/env-8s08da361qq2jqje.kubeconfig"
    PREFIX="mstr-env-wi3u4"
    ISERVER_POD="mstr-env-wi3u4-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_8S0"
    ;;
  3mfe8|env-5lih6wl7pvpnrygl)
    NS="env-5lih6wl7pvpnrygl"
    KUBECONFIG="${EKS_DIR}/env-5lih6wl7pvpnrygl.kubeconfig"
    PREFIX="mstr-env-sq2ay"
    ISERVER_POD="mstr-env-sq2ay-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_5LI"
    ;;
  9ahb2|env-xt7onwm5e9yt8dwa)
    NS="env-xt7onwm5e9yt8dwa"
    KUBECONFIG="${EKS_DIR}/env-xt7onwm5e9yt8dwa.kubeconfig"
    PREFIX="mstr-env-o1zo8"
    ISERVER_POD="mstr-env-o1zo8-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_XT7"
    ;;
  cainb|env-fa80od80v0elfksv)
    NS="env-fa80od80v0elfksv"
    KUBECONFIG="${EKS_DIR}/env-fa80od80v0elfksv.kubeconfig"
    PREFIX="mstr-env-jiat4"
    ISERVER_POD="mstr-env-jiat4-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_FA8"
    ;;
  lod74|env-kozcqnp2we5nr1uk)
    NS="env-kozcqnp2we5nr1uk"
    KUBECONFIG="${EKS_DIR}/env-kozcqnp2we5nr1uk.kubeconfig"
    PREFIX="mstr-env-ej2a5"
    ISERVER_POD="mstr-env-ej2a5-iserver-0"
    ISERVER_SVC_NP="${PREFIX}-iserver-nodeport"
    REPO_SVC_NP="${PREFIX}-repository-nodeport"
    ENV_KEY_PREFIX="ENV_KOZ"
    ;;
  *)
    echo "Usage: $0 <u6btx|pq2sm|v85h4|jlonq|pkb3f|3mfe8|9ahb2|cainb|lod74>"
    echo "       $0 u6btx    # env-ar1sr7v6ys5jhq96"
    echo "       $0 pq2sm    # env-h3j8i7mvvjo85j7g"
    echo "       $0 v85h4    # env-mdhjqg9uxfde763c"
    echo "       $0 jlonq    # env-o0glv9rywnajqv7i"
    echo "       $0 pkb3f    # env-8s08da361qq2jqje"
    echo "       $0 3mfe8    # env-5lih6wl7pvpnrygl"
    echo "       $0 9ahb2    # env-xt7onwm5e9yt8dwa"
    echo "       $0 cainb    # env-fa80od80v0elfksv"
    echo "       $0 lod74    # env-kozcqnp2we5nr1uk"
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
