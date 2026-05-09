#!/usr/bin/env bats

load 'helpers/test_helper'

ENTRY="$QA_SKILLS_ROOT/skills/eks-env/scripts/set-aiconfig.sh"
ENV_NS="env-mdhjqg9uxfde763c"
SECRET_NAME="mstr-env-nt3pv-ai-service-config"

write_set_aiconfig_fixture() {
  local eks_dir="$1"
  local json_path="$2"
  mkdir -p "$eks_dir"
  touch "$eks_dir/$ENV_NS.kubeconfig"
  cat > "$json_path" <<'EOF'
{"aiCanvas":{"useInsightPlus":true}}
EOF
}

write_set_aiconfig_stub() {
  local stub_dir="$1"
  local mode="$2"
  cat > "$stub_dir/kubectl" <<EOF
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "\$*" >> "\$KUBECTL_LOG"

case "\$*" in
  "get pods -n $ENV_NS --no-headers")
    printf '%s\n' \
      "mstr-env-nt3pv-iserver-0 1/1 Running 0 1d" \
      "mstr-env-nt3pv-collaboration-5b6d7d9c8f-abcde 1/1 Running 0 1d"
    exit 0
    ;;
  "get secret $SECRET_NAME -n $ENV_NS")
    echo "$SECRET_NAME"
    exit 0
    ;;
  "get secret $SECRET_NAME -n $ENV_NS --show-managed-fields -o json")
    python3 - <<'PY'
import json
mode = "$mode"
manager = "fabric8" if mode == "healthy" else "kubectl-patch"
operation = "Apply" if mode == "healthy" else "Update"
print(json.dumps({"metadata": {"managedFields": [{"manager": manager, "operation": operation}]}}))
PY
    exit 0
    ;;
  "apply --server-side --field-manager=fabric8 -f -")
    cat >/dev/null
    exit 0
    ;;
  "get secret $SECRET_NAME -n $ENV_NS -o json")
    python3 - <<'PY'
import base64, json
payload = base64.b64encode(b'{"aiCanvas":{"useInsightPlus":true}}').decode()
print(json.dumps({"data": {"aiConfig.json": payload}}))
PY
    exit 0
    ;;
  "delete pod mstr-env-nt3pv-collaboration-5b6d7d9c8f-abcde -n $ENV_NS")
    echo 'pod "mstr-env-nt3pv-collaboration-5b6d7d9c8f-abcde" deleted'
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

@test "set-aiconfig uses SSA and restarts the collaboration pod" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local json_path="$TEST_TEMP_DIR/aiconfig.json"
  local kubectl_log="$TEST_TEMP_DIR/kubectl.log"
  mkdir -p "$stub_dir"
  write_set_aiconfig_fixture "$eks_dir" "$json_path"
  write_set_aiconfig_stub "$stub_dir" healthy

  run env PATH="$stub_dir:$PATH" KUBECTL_LOG="$kubectl_log" EKS_DIR="$eks_dir" \
    bash "$ENTRY" v85h4 "$json_path"

  assert_success
  grep -Fq 'apply --server-side --field-manager=fabric8 -f -' "$kubectl_log"
  ! grep -Fq 'patch secret' "$kubectl_log"
  grep -Fq "delete pod mstr-env-nt3pv-collaboration-5b6d7d9c8f-abcde -n $ENV_NS" "$kubectl_log"
}

@test "set-aiconfig blocks apply when kubectl-patch owns the secret" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local json_path="$TEST_TEMP_DIR/aiconfig.json"
  local kubectl_log="$TEST_TEMP_DIR/kubectl.log"
  mkdir -p "$stub_dir"
  write_set_aiconfig_fixture "$eks_dir" "$json_path"
  write_set_aiconfig_stub "$stub_dir" stale

  run env PATH="$stub_dir:$PATH" KUBECTL_LOG="$kubectl_log" EKS_DIR="$eks_dir" \
    bash "$ENTRY" v85h4 "$json_path"

  assert_failure
  [[ "$output" == *"eks-clear-err"* ]]
  ! grep -Fq 'apply --server-side --field-manager=fabric8 -f -' "$kubectl_log"
}