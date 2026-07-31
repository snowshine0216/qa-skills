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
mode = "$mode"
disrupt = mode == "paconsumer"
status = {
    "installedGeneration": 1,
    "preCheckedGeneration": 1,
    "controllerState": "SERVICE_DISRUPTION" if disrupt else "RUNNING",
    "environmentStatus": "SERVICE_DISRUPTION" if disrupt else "RUNNING",
    # paconsumer mode simulates a frozen upgrade: spec.build ahead of installed.
    "installedBuildNumber": "12340" if disrupt else "12345",
    "installedVersion": "26.06",
}
if disrupt:
    status["errorMessage"] = ("The following services are not running: "
                              "paconsumer:ERROR | paconsumer is CrashLoopBackOff.")
print(json.dumps({
    "metadata": {
        "uid": "uid-123",
        "generation": 2 if disrupt else 1,
        "managedFields": [
            {"manager": "fabric8-kubernetes-client", "subresource": "status", "time": now}
        ],
    },
    "spec": {
        "microstrategyVersion": "26.06",
        "buildNumber": "12345",
        "imageRegistry": "mstrcmcdev.azurecr.io",
    },
    "status": status,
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
    if [ "$mode" = "paconsumer" ]; then
      printf '%s\n' "mstr-env-nt3pv-iserver-0 1/1 Running 0 1d" \
                    "mstr-env-nt3pv-paconsumer-7c9b 0/1 CrashLoopBackOff 9 31m"
    elif [ "$mode" = "pac_unreachable" ]; then
      # Simulate a kubectl/API failure listing pods (expired token, RBAC, etc.)
      echo "error: You must be logged in to the server (Unauthorized)" >&2
      exit 1
    else
      printf '%s\n' "mstr-env-nt3pv-iserver-0 1/1 Running 0 1d" \
                    "mstr-env-nt3pv-library-0 1/1 Running 0 1d"
    fi
    exit 0
    ;;
  "get jobs -n $ENV_NS --no-headers")
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n $ENV_NS --show-managed-fields -o json")
    python3 - <<'PY'
import json
mode = "$mode"
stale = mode == "stale"
manager = "kubectl-patch" if stale else "fabric8"
operation = "Update" if stale else "Apply"
print(json.dumps({"metadata": {"managedFields": [{"manager": manager, "operation": operation}]}}))
PY
    exit 0
    ;;
  "get mstrenvironment -n $ENV_NS -o jsonpath={.items[*].metadata.name}")
    # resolve_cr_name(): the CR name is derived, not assumed to be the namespace.
    # This fixture env is one of the majority where the two happen to match.
    echo "$ENV_NS"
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

@test "eks-doctor flags paconsumer PA-warehouse migration failure and routes to the playbook" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local kubectl_log="$TEST_TEMP_DIR/kubectl.log"
  mkdir -p "$stub_dir"
  write_doctor_fixture "$eks_dir"
  write_doctor_stub "$stub_dir" paconsumer

  run env PATH="$stub_dir:$PATH" KUBECTL_LOG="$kubectl_log" EKS_DIR="$eks_dir" bash "$ENTRY" v85h4

  assert_failure
  # Names the failing service and the warehouse subsystem
  [[ "$output" == *"paconsumer"* ]]
  [[ "$output" == *"Platform Analytics"* ]]
  # Routes to the debug.md playbook anchor
  [[ "$output" == *"common-failure-paconsumer-crashloop-platform-analytics-warehouse-migration-aborts-upgrade-frozen"* ]]
}

@test "eks-doctor reports paconsumer state UNKNOWN (not clean) when the pod list cannot be fetched" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local kubectl_log="$TEST_TEMP_DIR/kubectl.log"
  mkdir -p "$stub_dir"
  write_doctor_fixture "$eks_dir"
  write_doctor_stub "$stub_dir" pac_unreachable

  run env PATH="$stub_dir:$PATH" KUBECTL_LOG="$kubectl_log" EKS_DIR="$eks_dir" bash "$ENTRY" v85h4

  # A failed pod query must NOT be reported as a clean bill of health.
  # (explicit return so this is enforced, not just the final bats command)
  if echo "$output" | grep -q "no paconsumer pod in a crash/error state"; then
    echo "false-green: reported clean when the pod list could not be fetched" >&2
    echo "Output: $output" >&2
    return 1
  fi
  # The check must surface the UNKNOWN state (final command = enforced by bats).
  [[ "$output" == *"UNKNOWN"* ]]
}
