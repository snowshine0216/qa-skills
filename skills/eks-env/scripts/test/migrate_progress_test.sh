#!/usr/bin/env bash
# Unit tests for migrate-progress.sh — renders progress.md from .stages.tsv.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
RENDERER="$SCRIPTS/lib/migrate-progress.sh"

pass=0
fail=0
assert_contains() {
  local file="$1" needle="$2" name="$3"
  if grep -qF "$needle" "$file"; then echo "PASS $name"; pass=$((pass+1));
  else echo "FAIL $name: '$needle' not in $file"; fail=$((fail+1)); fi
}

# 1. All-pass render
tmp=$(mktemp -d)
cat > "$tmp/.stages.tsv" <<'EOF'
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T13:42:01Z	2026-04-27T13:42:04Z	3000	tanzu reachable; EKS control plane verified
1	discovery	pass	2026-04-27T13:42:04Z	2026-04-27T13:42:09Z	5000	eks_env_id=mstr-env-xyd9e
2	pull-tanzu	pass	2026-04-27T13:42:09Z	2026-04-27T13:42:11Z	2000	configOverride.properties pulled (3437 B)
3	snapshot-eks	pass	2026-04-27T13:42:11Z	2026-04-27T13:42:13Z	2000	snapshot saved (2609 B)
4	merge	pass	2026-04-27T13:42:13Z	2026-04-27T13:42:14Z	1000	merged 3447 B; subs=3; secrets preserved
5	push-rollout	pass	2026-04-27T13:42:14Z	2026-04-27T13:43:16Z	62000	rollout completed
6	smoke	pass	2026-04-27T13:43:16Z	2026-04-27T13:43:25Z	9000	all 6 checks passed
EOF
cat > "$tmp/header.tsv" <<'EOF'
alias	mode	tanzu_context	tanzu_namespace	tanzu_iserver_pod	eks_namespace	eks_iserver_pod	dns	eks_env_id	eks_kubeconfig
jlonq	config-only	tkgs-cluster-b	mstr-env-mci-jlonq-dev	mci-jlonq-dev-iserver-0	env-o0glv9rywnajqv7i	mstr-env-xyd9e-iserver-0	mci-jlonq-dev.hypernow.microstrategy.com	mstr-env-xyd9e	~/Documents/Repository/eks/env-o0glv9rywnajqv7i.kubeconfig
EOF
bash "$RENDERER" "$tmp" > "$tmp/progress.md" 2>&1 || { echo "FAIL renderer crashed"; exit 1; }
assert_contains "$tmp/progress.md" "Result: ✅ PASS" "all-pass renders Result PASS"
assert_contains "$tmp/progress.md" "Phase 0 — auth" "all-pass includes phase 0"
assert_contains "$tmp/progress.md" "Phase 6 — smoke" "all-pass includes phase 6"
assert_contains "$tmp/progress.md" "mstr-env-xyd9e" "coordinates table populated"

# 2. Mid-fail render
tmp2=$(mktemp -d)
cat > "$tmp2/.stages.tsv" <<'EOF'
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T13:42:01Z	2026-04-27T13:42:04Z	3000	ok
1	discovery	pass	2026-04-27T13:42:04Z	2026-04-27T13:42:09Z	5000	ok
2	pull-tanzu	pass	2026-04-27T13:42:09Z	2026-04-27T13:42:11Z	2000	ok
3	snapshot-eks	pass	2026-04-27T13:42:11Z	2026-04-27T13:42:13Z	2000	ok
4	merge	pass	2026-04-27T13:42:13Z	2026-04-27T13:42:14Z	1000	ok
5	push-rollout	fail	2026-04-27T13:42:14Z	2026-04-27T13:43:16Z	62000	rollout timed out after 5m
EOF
cp "$tmp/header.tsv" "$tmp2/header.tsv"
bash "$RENDERER" "$tmp2" > "$tmp2/progress.md"
assert_contains "$tmp2/progress.md" "Result: ❌ FAIL @ Phase 5" "mid-fail header"
assert_contains "$tmp2/progress.md" "rollout timed out" "failure summary surfaced"
assert_contains "$tmp2/progress.md" "⏸ skipped (prior failure)" "phase 6 marked skipped"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
