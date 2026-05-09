#!/usr/bin/env bash
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/clear-operator-error.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

TMP_EKS_DIR=$(mktemp -d)
STUB_DIR=$(mktemp -d)
LOG_FILE=$(mktemp)

cleanup() {
  rm -rf "$TMP_EKS_DIR" "$STUB_DIR"
  rm -f "$LOG_FILE"
}
trap cleanup EXIT

touch "$TMP_EKS_DIR/env-mdhjqg9uxfde763c.kubeconfig"

cat > "$STUB_DIR/kubectl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$KUBECTL_LOG"

if [[ "$1" == "patch" && "${2:-}" == "mstrenvironment" ]]; then
  has_field_manager=0
  for arg in "$@"; do
    if [[ "$arg" == "--field-manager=fabric8-kubernetes-client" ]]; then
      has_field_manager=1
    fi
  done
  if [[ "$has_field_manager" -eq 1 ]]; then
    echo 'mstrenvironment.cloud.microstrategy.com/env-mdhjqg9uxfde763c patched'
    exit 0
  fi
  echo 'status patch missing --field-manager=fabric8-kubernetes-client' >&2
  exit 42
fi

case "$*" in
  "get secret mstr-env-rtbin-ai-service-config -n env-mdhjqg9uxfde763c")
    echo "mstr-env-rtbin-ai-service-config"
    exit 0
    ;;
  "get secret mstr-env-rtbin-ai-service-config -n env-mdhjqg9uxfde763c --show-managed-fields -o json")
    python3 - <<'PY'
import json
print(json.dumps({"metadata": {"managedFields": [
    {"manager": "fabric8", "operation": "Apply"},
    {"manager": "kubectl-patch", "operation": "Update"},
]}}))
PY
    exit 0
    ;;
  replace\ -f\ *)
    exit 0
    ;;
  "get mstrenvironment env-mdhjqg9uxfde763c -n env-mdhjqg9uxfde763c -o custom-columns=NAME:.metadata.name,ENV:.status.environmentStatus,CTRL:.status.controllerState,ACTION:.status.actionStatus.status,GEN:.metadata.generation,INSTGEN:.status.installedGeneration")
    echo "env-mdhjqg9uxfde763c RUNNING RUNNING COMPLETED 1 1"
    exit 0
    ;;
  "get mstrenvironment env-mdhjqg9uxfde763c -n env-mdhjqg9uxfde763c -o jsonpath={.metadata.uid}")
    exit 0
    ;;
  *)
    echo "unexpected kubectl invocation: $*" >&2
    exit 1
    ;;
esac
EOF
chmod +x "$STUB_DIR/kubectl"

OUTPUT=$(PATH="$STUB_DIR:$PATH" KUBECTL_LOG="$LOG_FILE" EKS_DIR="$TMP_EKS_DIR" bash "$ENTRY" v85h4 2>&1)
STATUS=$?

if [[ "$STATUS" -eq 0 ]]; then
  note "PASS clear-operator-error.sh completes with field-manager-aware status patch"
else
  note "FAIL clear-operator-error.sh completes with field-manager-aware status patch"
  echo "$OUTPUT"
fi

if grep -Fq -- "--field-manager=fabric8-kubernetes-client" "$LOG_FILE"; then
  note "PASS clear-operator-error.sh patches status with fabric8-kubernetes-client field manager"
else
  note "FAIL clear-operator-error.sh patches status with fabric8-kubernetes-client field manager"
  cat "$LOG_FILE"
fi

echo
echo "summary: $pass passed, $fail failed"
exit $fail