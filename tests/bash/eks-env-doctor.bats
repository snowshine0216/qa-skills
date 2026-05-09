#!/usr/bin/env bats

load 'helpers/test_helper'

ENTRY="$QA_SKILLS_ROOT/skills/eks-env/scripts/eks-doctor.sh"
ENV_NS="env-mdhjqg9uxfde763c"

write_doctor_fixture() {
  local eks_dir="$1"
  mkdir -p "$eks_dir"
  touch "$eks_dir/$ENV_NS.kubeconfig"
}

write_doctor_stub() {
  local stub_dir="$1"
  local mode="$2"
  cat > "$stub_dir/kubectl" <<EOF
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "\$*" >> "\$KUBECTL_LOG"

case "\$*" in
  "get mstrenvironment $ENV_NS -n $ENV_NS --show-managed-fields -o json")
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
        ],
    },
    "spec": {
        "microstrategyVersion": "26.06",
        "buildNumber": "12345",
        "imageRegistry": "mstrcmcdev.azurecr.io",
    },
    "status": {
        "installedGeneration": 1,
        "preCheckedGeneration": 1,
        "controllerState": "RUNNING",
        "environmentStatus": "RUNNING",
        "installedBuildNumber": "12345",
        "installedVersion": "26.06",
    },
}))
PY
    exit 0
    ;;
  "get events -n $ENV_NS --field-selector involvedObject.uid=uid-123 -o jsonpath={range .items[*]}{.message}{\"\\n\"}{end}")
    exit 0
    ;;
  "get pods -n $ENV_NS -o jsonpath={range .items[*]}{range .spec.containers[*]}{.image}{\"\\n\"}{end}{end}")
    printf '%s\n' "mstrcmcdev.azurecr.io/mstr-iserver:26.06" "mstrcmcdev.azurecr.io/mstr-library:26.06"
    exit 0
    ;;
  "get pods -n $ENV_NS --no-headers")
    printf '%s\n' "mstr-env-nt3pv-iserver-0 1/1 Running 0 1d" "mstr-env-nt3pv-library-0 1/1 Running 0 1d"
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n $ENV_NS --show-managed-fields -o json")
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

@test "eks-doctor stays healthy when ai-service secret ownership is clean" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local kubectl_log="$TEST_TEMP_DIR/kubectl.log"
  mkdir -p "$stub_dir"
  write_doctor_fixture "$eks_dir"
  write_doctor_stub "$stub_dir" healthy

  run env PATH="$stub_dir:$PATH" KUBECTL_LOG="$kubectl_log" EKS_DIR="$eks_dir" bash "$ENTRY" v85h4

  assert_success
  [[ "$output" == *"HEALTHY"* ]]
}

@test "eks-doctor fails and suggests eks-clear-err for stale secret ownership" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local kubectl_log="$TEST_TEMP_DIR/kubectl.log"
  mkdir -p "$stub_dir"
  write_doctor_fixture "$eks_dir"
  write_doctor_stub "$stub_dir" stale

  run env PATH="$stub_dir:$PATH" KUBECTL_LOG="$kubectl_log" EKS_DIR="$eks_dir" bash "$ENTRY" v85h4

  assert_failure
  [[ "$output" == *"eks-clear-err"* ]]
}