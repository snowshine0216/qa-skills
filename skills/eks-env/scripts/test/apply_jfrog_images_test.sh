#!/usr/bin/env bash
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/apply-jfrog-images.sh"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

TMP_EKS_DIR=$(mktemp -d)
STUB_DIR=$(mktemp -d)
CURL_LOG=$(mktemp)
YAML_PATH="$TMP_EKS_DIR/env-mdhjqg9uxfde763c.yaml"

cleanup() {
  rm -rf "$TMP_EKS_DIR" "$STUB_DIR"
  rm -f "$CURL_LOG"
}
trap cleanup EXIT

touch "$TMP_EKS_DIR/env-mdhjqg9uxfde763c.kubeconfig"
cat > "$YAML_PATH" <<'EOF'
apiVersion: cloud.microstrategy.com/v1beta1
kind: MstrEnvironment
metadata:
  name: env-mdhjqg9uxfde763c
spec:
  microstrategyVersion: "26.06"
EOF

cat > "$STUB_DIR/curl" <<'EOF'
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
chmod +x "$STUB_DIR/curl"

OUTPUT=$(PATH="$STUB_DIR:$PATH" CURL_LOG="$CURL_LOG" EKS_DIR="$TMP_EKS_DIR" bash "$ENTRY" v85h4 --build 11.6.0600.0420 --no-secret --no-apply 2>&1)
STATUS=$?

if [[ "$STATUS" -eq 0 ]]; then
  note "PASS apply-jfrog-images.sh accepts --build for exact container build pinning"
else
  note "FAIL apply-jfrog-images.sh accepts --build for exact container build pinning"
  echo "$OUTPUT"
fi

if grep -Fq 'api/version/official/latest' "$CURL_LOG"; then
  note "FAIL apply-jfrog-images.sh must not call latest branch API when --build is provided"
  cat "$CURL_LOG"
else
  note "PASS apply-jfrog-images.sh skips latest branch API when --build is provided"
fi

if grep -Fq 'api/docker/tags?query_version=11.6.0600.0420' "$CURL_LOG"; then
  note "PASS apply-jfrog-images.sh fetches docker tags for the requested build"
else
  note "FAIL apply-jfrog-images.sh fetches docker tags for the requested build"
  cat "$CURL_LOG"
fi

if grep -Fq 'buildNumber: 11.6.0600.0420' "$YAML_PATH" && grep -Fq 'mstr-mobile: web-0420' "$YAML_PATH"; then
  note "PASS apply-jfrog-images.sh patches buildNumber and image tags for exact build"
else
  note "FAIL apply-jfrog-images.sh patches buildNumber and image tags for exact build"
  cat "$YAML_PATH"
fi

echo
echo "summary: $pass passed, $fail failed"
exit $fail