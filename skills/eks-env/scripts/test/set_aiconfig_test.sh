#!/usr/bin/env bash
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/set-aiconfig.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

run_script() {
  local stub_dir="$1"
  local log_file="$2"
  PATH="$stub_dir:$PATH" KUBECTL_LOG="$log_file" EKS_DIR="$TMP_EKS_DIR" bash "$ENTRY" v85h4 "$TMP_JSON" 2>&1
}

STUB_DIR=$(mktemp -d)
TMP_EKS_DIR=$(mktemp -d)
TMP_JSON=$(mktemp)
LOG_FILE=$(mktemp)

cleanup() {
  rm -rf "$STUB_DIR" "$TMP_EKS_DIR"
  rm -f "$TMP_JSON" "$LOG_FILE"
}
trap cleanup EXIT

cat > "$TMP_JSON" <<'EOF'
{"aiCanvas":{"useInsightPlus":true}}
EOF

touch "$TMP_EKS_DIR/env-mdhjqg9uxfde763c.kubeconfig"

cat > "$STUB_DIR/kubectl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$KUBECTL_LOG"

case "$*" in
  "get pods -n env-mdhjqg9uxfde763c --no-headers")
    echo "mstr-env-nt3pv-iserver-0 1/1 Running 0 1d"
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n env-mdhjqg9uxfde763c")
    echo "mstr-env-nt3pv-ai-service-config"
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n env-mdhjqg9uxfde763c --show-managed-fields -o json")
    python3 - <<'PY'
import json
print(json.dumps({"metadata": {"managedFields": [{"manager": "fabric8", "operation": "Apply"}]}}))
PY
    exit 0
    ;;
  "apply --server-side --field-manager=fabric8 -f -")
    cat >/dev/null
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n env-mdhjqg9uxfde763c -o json")
    python3 - <<'PY'
import base64, json
payload = base64.b64encode(b'{"aiCanvas":{"useInsightPlus":true}}').decode()
print(json.dumps({"data": {"aiConfig.json": payload}}))
PY
    exit 0
    ;;
  "get pods -n env-mdhjqg9uxfde763c --no-headers")
    echo "mstr-env-nt3pv-collaboration-5b6d7d9c8f-abcde 1/1 Running 0 1d"
    exit 0
    ;;
  "delete pod mstr-env-nt3pv-collaboration-5b6d7d9c8f-abcde -n env-mdhjqg9uxfde763c")
    echo "pod \"mstr-env-nt3pv-collaboration-5b6d7d9c8f-abcde\" deleted"
    exit 0
    ;;
  *)
    echo "unexpected kubectl invocation: $*" >&2
    exit 1
    ;;
esac
EOF
chmod +x "$STUB_DIR/kubectl"

OUTPUT=$(run_script "$STUB_DIR" "$LOG_FILE")
STATUS=$?

if [[ "$STATUS" -eq 0 ]]; then
  note "PASS set-aiconfig.sh completes with SSA stub"
else
  note "FAIL set-aiconfig.sh exits successfully with SSA stub"
  echo "$OUTPUT"
fi

if grep -Fq "apply --server-side --field-manager=fabric8 -f -" "$LOG_FILE"; then
  note "PASS set-aiconfig.sh uses server-side apply with fabric8 field manager"
else
  note "FAIL set-aiconfig.sh uses server-side apply with fabric8 field manager"
  cat "$LOG_FILE"
fi

if grep -Fq "patch secret" "$LOG_FILE"; then
  note "FAIL set-aiconfig.sh must not use kubectl patch"
  cat "$LOG_FILE"
else
  note "PASS set-aiconfig.sh avoids kubectl patch"
fi

STALE_STUB_DIR=$(mktemp -d)
STALE_LOG_FILE=$(mktemp)

cat > "$STALE_STUB_DIR/kubectl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$KUBECTL_LOG"

case "$*" in
  "get pods -n env-mdhjqg9uxfde763c --no-headers")
    echo "mstr-env-nt3pv-iserver-0 1/1 Running 0 1d"
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n env-mdhjqg9uxfde763c")
    echo "mstr-env-nt3pv-ai-service-config"
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n env-mdhjqg9uxfde763c --show-managed-fields -o json")
    python3 - <<'PY'
import json
print(json.dumps({"metadata": {"managedFields": [{"manager": "kubectl-patch", "operation": "Update"}]}}))
PY
    exit 0
    ;;
  "apply --server-side --field-manager=fabric8 -f -")
    cat >/dev/null
    exit 0
    ;;
  "get secret mstr-env-nt3pv-ai-service-config -n env-mdhjqg9uxfde763c -o json")
    python3 - <<'PY'
import base64, json
payload = base64.b64encode(b'{"aiCanvas":{"useInsightPlus":true}}').decode()
print(json.dumps({"data": {"aiConfig.json": payload}}))
PY
    exit 0
    ;;
  *)
    echo "unexpected kubectl invocation: $*" >&2
    exit 1
    ;;
esac
EOF
chmod +x "$STALE_STUB_DIR/kubectl"

STALE_OUTPUT=$(run_script "$STALE_STUB_DIR" "$STALE_LOG_FILE")
STALE_STATUS=$?

if [[ "$STALE_STATUS" -ne 0 ]]; then
  note "PASS set-aiconfig.sh blocks apply when kubectl-patch owns the secret"
else
  note "FAIL set-aiconfig.sh blocks apply when kubectl-patch owns the secret"
  echo "$STALE_OUTPUT"
fi

if grep -Fq "eks-clear-err" <<<"$STALE_OUTPUT"; then
  note "PASS set-aiconfig.sh tells the user to run eks-clear-err on stale managers"
else
  note "FAIL set-aiconfig.sh tells the user to run eks-clear-err on stale managers"
  echo "$STALE_OUTPUT"
fi

if grep -Fq "apply --server-side --field-manager=fabric8 -f -" "$STALE_LOG_FILE"; then
  note "FAIL set-aiconfig.sh must not apply when stale kubectl manager is present"
  cat "$STALE_LOG_FILE"
else
  note "PASS set-aiconfig.sh skips apply when stale kubectl manager is present"
fi

echo
echo "summary: $pass passed, $fail failed"
exit $fail