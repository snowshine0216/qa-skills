#!/usr/bin/env bash
# Unit tests for gen-kubeconfig.sh
# Asserts: --help works, missing args error, valid args produce correct YAML
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENTRY="$HERE/../gen-kubeconfig.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

TMPDIR="$(mktemp -d)"
cleanup() { rm -rf "$TMPDIR"; }
trap cleanup EXIT

TOKEN="eyJhbGciOiJSUzI1NiIsImtpZCI6ImZha2UifQ.test.sig"

# Test 1: --help exits 0
if bash "$ENTRY" --help >/dev/null 2>&1; then
  note "PASS --help exits 0"
else
  note "FAIL --help should exit 0"
fi

# Test 2: missing --cluster errors
if bash "$ENTRY" --server https://x:6443 --token t --namespace ns >/dev/null 2>&1; then
  note "FAIL missing --cluster should error"
else
  note "PASS missing --cluster errors out"
fi

# Test 3: missing --server errors
if bash "$ENTRY" --cluster C --token t --namespace ns >/dev/null 2>&1; then
  note "FAIL missing --server should error"
else
  note "PASS missing --server errors out"
fi

# Test 4: missing --token errors
if bash "$ENTRY" --cluster C --server https://x:6443 --namespace ns >/dev/null 2>&1; then
  note "FAIL missing --token should error"
else
  note "PASS missing --token errors out"
fi

# Test 5: missing --namespace errors
if bash "$ENTRY" --cluster C --server https://x:6443 --token t >/dev/null 2>&1; then
  note "FAIL missing --namespace should error"
else
  note "PASS missing --namespace errors out"
fi

# Test 6: generates valid kubeconfig YAML with expected fields
OUTPUT="$TMPDIR/test.kubeconfig"
bash "$ENTRY" \
  --cluster Cluster-CTC \
  --server https://10.16.34.50:6443 \
  --token "$TOKEN" \
  --namespace env-yi0xg96n \
  --output "$OUTPUT" >/dev/null 2>&1

if [[ -f "$OUTPUT" ]]; then
  note "PASS output file created"
else
  note "FAIL output file not created"; exit 1
fi

CONTENT="$(cat "$OUTPUT")"

check_field() {
  local label="$1" pattern="$2"
  if echo "$CONTENT" | grep -q "$pattern"; then
    note "PASS $label"
  else
    note "FAIL $label (pattern: $pattern)"
  fi
}

check_field "apiVersion v1"              "apiVersion: v1"
check_field "kind Config"               "kind: Config"
check_field "cluster name"              "name: Cluster-CTC"
check_field "server URL"                "server: https://10.16.34.50:6443"
check_field "insecure-skip-tls-verify"  "insecure-skip-tls-verify: true"
check_field "user name sa-user"         "name: sa-user"
check_field "token present"             "token: $TOKEN"
check_field "context name"              "name: sa-context-Cluster-CTC"
check_field "namespace in context"      "namespace: env-yi0xg96n"
check_field "current-context"           "current-context: sa-context-Cluster-CTC"

# Test 7: --no-skip-tls-verify sets verify to false
OUTPUT2="$TMPDIR/test-tls.kubeconfig"
bash "$ENTRY" \
  --cluster C \
  --server https://x:6443 \
  --token t \
  --namespace ns \
  --no-skip-tls-verify \
  --output "$OUTPUT2" >/dev/null 2>&1

if grep -q "insecure-skip-tls-verify: false" "$OUTPUT2"; then
  note "PASS --no-skip-tls-verify writes false"
else
  note "FAIL --no-skip-tls-verify did not write false"
fi

echo ""
echo "Results: $pass passed, $fail failed"
[[ $fail -eq 0 ]] && exit 0 || exit 1
