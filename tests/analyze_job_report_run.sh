#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$ROOT_DIR/skills/analyze-job-report/scripts/run.sh"
TMP_DIR="$(mktemp -d)"
HOME_DIR="$TMP_DIR/home"
mkdir -p "$HOME_DIR"
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

FAKE_BIN="$TMP_DIR/bin"
mkdir -p "$FAKE_BIN"

cat > "$FAKE_BIN/node" <<'NODE'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "SPAWN_BRIDGE=${SPAWN_BRIDGE:-}" > "$NODE_CAPTURE_FILE"
printf '%s\n' "BASE_URL=${BASE_URL:-}" >> "$NODE_CAPTURE_FILE"
printf '%s\n' "ARGV=$*" >> "$NODE_CAPTURE_FILE"
NODE
chmod +x "$FAKE_BIN/node"

run_usage_test() {
  if HOME="$HOME_DIR" bash "$SCRIPT" >/dev/null 2>"$TMP_DIR/usage.err"; then
    echo "expected usage check to fail"
    exit 1
  fi
  grep -q "Usage: run.sh <jenkins_job_url>" "$TMP_DIR/usage.err"
}

run_api_reject_test() {
  if HOME="$HOME_DIR" SPAWN_BRIDGE=api bash "$SCRIPT" "http://jenkins/job/A/1" >/dev/null 2>"$TMP_DIR/api.err"; then
    echo "expected api bridge check to fail"
    exit 1
  fi
  grep -q "SPAWN_BRIDGE=api is not allowed" "$TMP_DIR/api.err"
}

run_forces_orchestrator_test() {
  export PATH="$FAKE_BIN:$PATH"
  export NODE_CAPTURE_FILE="$TMP_DIR/node_capture.txt"
  HOME="$HOME_DIR" SPAWN_BRIDGE=orchestrator bash "$SCRIPT" "http://jenkins/job/Any/1" >/dev/null 2>"$TMP_DIR/run.err"
  grep -q "SPAWN_BRIDGE=orchestrator" "$NODE_CAPTURE_FILE"
  grep -q "BASE_URL=" "$NODE_CAPTURE_FILE"
  grep -q "analyze-job-report.mjs http://jenkins/job/Any/1" "$NODE_CAPTURE_FILE"
}

run_base_url_flag_test() {
  export PATH="$FAKE_BIN:$PATH"
  export NODE_CAPTURE_FILE="$TMP_DIR/node_capture_base_url.txt"
  HOME="$HOME_DIR" SPAWN_BRIDGE=orchestrator bash "$SCRIPT" "http://jenkins/job/Any/2" --base-url "https://test.example.com" >/dev/null 2>"$TMP_DIR/base-url.err"
  grep -q "SPAWN_BRIDGE=orchestrator" "$NODE_CAPTURE_FILE"
  grep -q "BASE_URL=https://test.example.com" "$NODE_CAPTURE_FILE"
  grep -q "analyze-job-report.mjs http://jenkins/job/Any/2" "$NODE_CAPTURE_FILE"
}

run_unknown_arg_test() {
  if HOME="$HOME_DIR" SPAWN_BRIDGE=orchestrator bash "$SCRIPT" "http://jenkins/job/Any/3" --bad-flag >/dev/null 2>"$TMP_DIR/unknown.err"; then
    echo "expected unknown argument check to fail"
    exit 1
  fi
  grep -q "Unknown argument: --bad-flag" "$TMP_DIR/unknown.err"
}

run_usage_test
run_api_reject_test
run_forces_orchestrator_test
run_base_url_flag_test
run_unknown_arg_test

echo "analyze_job_report_run.sh: PASS"
