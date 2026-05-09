#!/usr/bin/env bats

load 'helpers/test_helper'

ENTRY="$QA_SKILLS_ROOT/skills/eks-env/scripts/apply-jfrog-images.sh"
ENV_NS="env-mdhjqg9uxfde763c"
BUILD_VERSION="11.6.0600.0420"

write_apply_fixture() {
  local eks_dir="$1"
  mkdir -p "$eks_dir"
  touch "$eks_dir/$ENV_NS.kubeconfig"
  cat > "$eks_dir/$ENV_NS.yaml" <<'EOF'
apiVersion: cloud.microstrategy.com/v1beta1
kind: MstrEnvironment
metadata:
  name: env-mdhjqg9uxfde763c
spec:
  microstrategyVersion: "26.06"
EOF
}

write_curl_stub() {
  local stub_dir="$1"
  cat > "$stub_dir/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$CURL_LOG"

url=""
out_file=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -o)
      out_file="${2:?missing -o value}"
      shift 2
      ;;
    http*)
      url="$1"
      shift
      ;;
    *)
      shift
      ;;
  esac
done

emit_json() {
  if [[ -n "$out_file" ]]; then
    printf '%s\n' "$1" > "$out_file"
  else
    printf '%s\n' "$1"
  fi
}

case "$url" in
  *'/api/version/official/latest?'*)
    echo 'unexpected latest-version lookup for an exact build pin' >&2
    exit 42
    ;;
  *'/api/docker/tags?query_version=11.6.0600.0420')
    emit_json '{"images":[{"name":"biweb","tag":"web-0420"},{"name":"mstr-iserver","tag":"iserver-0420"}]}'
    exit 0
    ;;
  *)
    echo "unexpected curl url: $url" >&2
    exit 1
    ;;
esac
EOF
  chmod +x "$stub_dir/curl"
}

write_kubectl_secret_stub() {
  local stub_dir="$1"
  cat > "$stub_dir/kubectl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$KUBECTL_LOG"

case "$*" in
  create\ secret\ docker-registry\ jfrog-secret*)
    cat <<'YAML'
apiVersion: v1
kind: Secret
metadata:
  name: jfrog-secret
YAML
    exit 0
    ;;
  "apply -f -")
    cat >/dev/null
    exit 0
    ;;
  *)
    echo "unexpected kubectl invocation: $*" >&2
    exit 1
    ;;
esac
EOF
  chmod +x "$stub_dir/kubectl"
}

@test "apply-jfrog-images patches an exact build without depending on PyYAML" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local curl_log="$TEST_TEMP_DIR/curl.log"
  mkdir -p "$stub_dir"
  write_apply_fixture "$eks_dir"
  write_curl_stub "$stub_dir"
  cat > "$stub_dir/yaml.py" <<'PY'
raise ModuleNotFoundError("No module named 'yaml'")
PY

  run env PATH="$stub_dir:$PATH" PYTHONPATH="$stub_dir" CURL_LOG="$curl_log" EKS_DIR="$eks_dir" \
    bash "$ENTRY" v85h4 --build "$BUILD_VERSION" --no-secret --no-apply

  assert_success
  ! grep -Fq 'api/version/official/latest' "$curl_log"
  grep -Fq 'api/docker/tags?query_version=11.6.0600.0420' "$curl_log"
  grep -Fq 'buildNumber: 11.6.0600.0420' "$eks_dir/$ENV_NS.yaml"
  grep -Fq 'mstr-mobile: web-0420' "$eks_dir/$ENV_NS.yaml"
}

@test "apply-jfrog-images creates jfrog-secret for the effective registry host" {
  local eks_dir="$TEST_TEMP_DIR/eks"
  local stub_dir="$TEST_TEMP_DIR/bin"
  local curl_log="$TEST_TEMP_DIR/curl.log"
  local kubectl_log="$TEST_TEMP_DIR/kubectl.log"
  local env_file="$TEST_TEMP_DIR/jfrog.env"
  mkdir -p "$stub_dir"
  write_apply_fixture "$eks_dir"
  write_curl_stub "$stub_dir"
  write_kubectl_secret_stub "$stub_dir"
  cat > "$env_file" <<'EOF'
JFROG_USER="robot-user"
JFROG_TOKEN="robot-token"
EOF

  run env PATH="$stub_dir:$PATH" CURL_LOG="$curl_log" KUBECTL_LOG="$kubectl_log" EKS_DIR="$eks_dir" \
    bash "$ENTRY" v85h4 --build "$BUILD_VERSION" --registry registry.example.com/team/virtual \
      --env-file "$env_file" --no-apply

  assert_success
  grep -Fq -- '--docker-server=registry.example.com' "$kubectl_log"
  ! grep -Fq -- '--docker-server=jfrog.internal.microstrategy.com' "$kubectl_log"
}