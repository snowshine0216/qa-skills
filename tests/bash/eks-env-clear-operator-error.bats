#!/usr/bin/env bats

load 'helpers/test_helper'

ENTRY="$QA_SKILLS_ROOT/skills/eks-env/scripts/clear-operator-error.sh"
ENV_NS="env-mdhjqg9uxfde763c"
SECRET_NAME="mstr-env-rtbin-ai-service-config"

write_clear_fixture() {
  local eks_dir="$1"
  mkdir -p "$eks_dir"
  touch "$eks_dir/$ENV_NS.kubeconfig"
}

write_clear_stub() {
  local stub_dir="$1"
  cat > "$stub_dir/kubectl" <<EOF
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "\$*" >> "\$KUBECTL_LOG"

if [[ "\$1" == "patch" && "\${2:-}" == "mstrenvironment" ]]; then
  has_field_manager=0
  for arg in "\$@"; do
    if [[ "\$arg" == "--field-manager=fabric8-kubernetes-client" ]]; then
      has_field_manager=1
    fi
  done
  if [[ "\$has_field_manager" -eq 1 ]]; then
    echo 'mstrenvironment.cloud.microstrategy.com/env-mdhjqg9uxfde763c patched'
    exit 0
  fi
  echo 'status patch missing --field-manager=fabric8-kubernetes-client' >&2
  exit 42
fi

case "\$*" in
  "get secret $SECRET_NAME -n $ENV_NS")
    echo "$SECRET_NAME"
    exit 0
    ;;
  "get secret $SECRET_NAME -n $ENV_NS --show-managed-fields -o json")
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
  "get mstrenvironment $ENV_NS -n $ENV_NS -o custom-columns=NAME:.metadata.name,ENV:.status.environmentStatus,CTRL:.status.controllerState,ACTION:.status.actionStatus.status,GEN:.metadata.generation,INSTGEN:.status.installedGeneration")
    echo "$ENV_NS RUNNING RUNNING COMPLETED 1 1"
    exit 0
    ;;
  "get mstrenvironment $ENV_NS -n $ENV_NS -o jsonpath={.metadata.uid}")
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

@test "clear-operator-error patches status with fabric8 field manager" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local kubectl_log="$TEST_TEMP_DIR/kubectl.log"
  mkdir -p "$stub_dir"
  write_clear_fixture "$eks_dir"
  write_clear_stub "$stub_dir"

  run env PATH="$stub_dir:$PATH" KUBECTL_LOG="$kubectl_log" EKS_DIR="$eks_dir" bash "$ENTRY" v85h4

  assert_success
  grep -Fq -- '--field-manager=fabric8-kubernetes-client' "$kubectl_log"
}