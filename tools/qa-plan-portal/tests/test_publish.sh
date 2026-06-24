#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PUBLISH="$HERE/../publish.sh"
fail() { echo "FAIL: $1" >&2; exit 1; }

tmpmd="$(mktemp /tmp/qa_plan_XXXX.md)"; echo "# t" > "$tmpmd"
trap 'rm -f "$tmpmd"' EXIT

# 1) dry-run prints scp target and viewer url
out="$(PUBLISH_DRY_RUN=1 SSH_HOST=admin@10.23.38.9 PLAN_REMOTE_DIR=/home/admin/qa-plan \
      bash "$PUBLISH" BCVE-8234 "$tmpmd")"
echo "$out" | grep -q "admin@10.23.38.9:/home/admin/qa-plan/BCVE-8234.md" || fail "missing scp target: $out"
echo "$out" | grep -q "http://10.23.38.9:8060/view?key=BCVE-8234" || fail "missing viewer url: $out"

# 2) bad key rejected
if PUBLISH_DRY_RUN=1 bash "$PUBLISH" "bad key" "$tmpmd" 2>/dev/null; then fail "bad key accepted"; fi

# 3) missing md rejected
if PUBLISH_DRY_RUN=1 bash "$PUBLISH" BCVE-8234 /no/such.md 2>/dev/null; then fail "missing md accepted"; fi

echo "PASS test_publish.sh"
