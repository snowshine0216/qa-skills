#!/usr/bin/env bash
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/eks-doctor.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

TMP_EKS_DIR=$(mktemp -d)
touch "$TMP_EKS_DIR/env-mdhjqg9uxfde763c.kubeconfig"

cleanup() {
  rm -rf "$TMP_EKS_DIR" "$HEALTHY_STUB_DIR" "$STALE_STUB_DIR"
  rm -f "$HEALTHY_LOG_FILE" "$STALE_LOG_FILE"
}
trap cleanup EXIT

make_stub() {
  local stub_dir="$1"
  local mode="$2"

  cat > "$stub_dir/kubectl" <<EOF
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "\$*" >> "\$KUBECTL_LOG"

case "\$*" in
  "get mstrenvironment env-mdhjqg9uxfde763c -n env-mdhjqg9uxfde763c --show-managed-fields -o json")
    python3 - <<'PY'
from datetime import datetime, timezone
import json

now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
print(json.dumps({
    "metadata": {
        "uid": "uid-123",
        "generation": 1,
        "managedFields": [
            {"manager": "fabric8-kubernetes-client", "subresource": "status", "time": now}
        ]
    },
    "spec": {
        "microstrategyVersion": "26.06",
        "buildNumber": "12345",
        "imageRegistry": "mstrcmcdev.azurecr.io"
    },
    "status": {
        "installedGeneration": 1,
        "preCheckedGeneration": 1,
        "controllerState": "RUNNING",
        "environmentStatus": "RUNNING",
        "installedBuildNumber": "12345",
        "installedVersion": "26.06"
    }
}))
PY
    exit 0
    ;;
  "get events -n env-mdhjqg9uxfde763c --field-selector involvedObject.uid=uid-123 -o jsonpath={range .items[*]}{.message}{\"\\n\"}{end}")
    exit 0
    ;;
  "get pods -n env-mdhjqg9uxfde763c -o jsonpath={range .items[*]}{range .spec.containers[*]}{.image}{\"\\n\"}{end}{end}")
    printf '%s\n' "mstrcmcdev.azurecr.io/mstr-iserver:26.06" "mstrcmcdev.azurecr.io/mstr-library:26.06"
    exit 0
    ;;
  "get pods -n env-mdhjqg9uxfde763c --no-headers")
    printf '%s\n' "mstr-env-nt3pv-iserver-0 1/1 Running 0 1d" "mstr-env-nt3pv-library-0 1/1 Running 0 1d"
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n env-mdhjqg9uxfde763c --show-managed-fields -o json")
    python3 - <<'PY'
import json
mode = "$mode"
manager = "fabric8" if mode == "healthy" else "kubectl-patch"
operation = "Apply" if mode == "healthy" else "Update"
print(json.dumps({"metadata": {"managedFields": [{"manager": manager, "operation": operation}]}}))
PY
    exit 0
    ;;
  *)
    echo "unexpected kubectl invocation: \$*" >&2
    exit 1
    ;;
esac
EOF
  chmod +x "$stub_dir/kubectl"
}

run_doctor() {
  local stub_dir="$1"
  local log_file="$2"
  PATH="$stub_dir:$PATH" KUBECTL_LOG="$log_file" EKS_DIR="$TMP_EKS_DIR" bash "$ENTRY" v85h4 2>&1
}

HEALTHY_STUB_DIR=$(mktemp -d)
HEALTHY_LOG_FILE=$(mktemp)
make_stub "$HEALTHY_STUB_DIR" healthy

HEALTHY_OUTPUT=$(run_doctor "$HEALTHY_STUB_DIR" "$HEALTHY_LOG_FILE")
HEALTHY_STATUS=$?

if [[ "$HEALTHY_STATUS" -eq 0 ]]; then
  note "PASS eks-doctor stays healthy when the ai-service secret has no stale kubectl manager"
else
  note "FAIL eks-doctor stays healthy when the ai-service secret has no stale kubectl manager"
  echo "$HEALTHY_OUTPUT"
fi

STALE_STUB_DIR=$(mktemp -d)
STALE_LOG_FILE=$(mktemp)
make_stub "$STALE_STUB_DIR" stale

STALE_OUTPUT=$(run_doctor "$STALE_STUB_DIR" "$STALE_LOG_FILE")
STALE_STATUS=$?

if [[ "$STALE_STATUS" -ne 0 ]]; then
  note "PASS eks-doctor fails when the ai-service secret has stale kubectl-patch ownership"
else
  note "FAIL eks-doctor fails when the ai-service secret has stale kubectl-patch ownership"
  echo "$STALE_OUTPUT"
fi

if grep -Fq "eks-clear-err" <<<"$STALE_OUTPUT"; then
  note "PASS eks-doctor suggests eks-clear-err for stale secret ownership"
else
  note "FAIL eks-doctor suggests eks-clear-err for stale secret ownership"
  echo "$STALE_OUTPUT"
fi

echo
echo "summary: $pass passed, $fail failed"
exit $fail