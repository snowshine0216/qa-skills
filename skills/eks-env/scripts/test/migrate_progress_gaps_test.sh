#!/usr/bin/env bash
# Gap tests for migrate-progress.sh — covers paths missed by migrate_progress_test.sh:
#   - Full-mode header.tsv renders extra artifact lines (manifest.tsv, eks-backup-*)
#   - Rollback block is present and contains kubectl commands
#   - Missing .stages.tsv exits non-zero
#   - Missing header.tsv exits non-zero
#   - Full-mode fail lists 1a/1b/4a/4b/4c/5a phases in the skipped remainder
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
RENDERER="$SCRIPTS/lib/migrate-progress.sh"

pass=0
fail=0

assert_contains() {
  local file="$1" needle="$2" name="$3"
  if grep -qF "$needle" "$file"; then echo "PASS $name"; pass=$((pass+1));
  else echo "FAIL $name: '$needle' not found in $file"; fail=$((fail+1)); fi
}

assert_not_contains() {
  local file="$1" needle="$2" name="$3"
  if ! grep -qF "$needle" "$file"; then echo "PASS $name"; pass=$((pass+1));
  else echo "FAIL $name: '$needle' should NOT be in $file"; fail=$((fail+1)); fi
}

assert_rc_nonzero() {
  local rc="$1" name="$2"
  if [[ "$rc" -ne 0 ]]; then echo "PASS $name"; pass=$((pass+1));
  else echo "FAIL $name: expected non-zero exit, got 0"; fail=$((fail+1)); fi
}

# Shared header for full-mode runs
make_header() {
  local dir="$1" mode="$2"
  cat > "$dir/header.tsv" <<EOF
alias	mode	tanzu_context	tanzu_namespace	tanzu_iserver_pod	eks_namespace	eks_iserver_pod	dns	eks_env_id	eks_kubeconfig
jlonq	${mode}	tkgs-cluster-b	mstr-env-mci-jlonq-dev	mci-jlonq-dev-iserver-0	env-o0glv9rywnajqv7i	mstr-env-xyd9e-iserver-0	mci-jlonq-dev.hypernow.microstrategy.com	mstr-env-xyd9e	~/Documents/Repository/eks/env-o0glv9rywnajqv7i.kubeconfig
EOF
}

# ---------- Test 1: missing .stages.tsv exits non-zero ----------
tmp=$(mktemp -d)
make_header "$tmp" config-only
bash "$RENDERER" "$tmp" > /dev/null 2>&1 && rc=0 || rc=$?
assert_rc_nonzero "$rc" "missing .stages.tsv exits non-zero"
rm -rf "$tmp"

# ---------- Test 2: missing header.tsv exits non-zero ----------
tmp=$(mktemp -d)
printf "phase_id\tname\tstatus\tstarted_at\tfinished_at\tduration_ms\tsummary\n" > "$tmp/.stages.tsv"
bash "$RENDERER" "$tmp" > /dev/null 2>&1 && rc=0 || rc=$?
assert_rc_nonzero "$rc" "missing header.tsv exits non-zero"
rm -rf "$tmp"

# ---------- Test 3: Rollback block present in config-only all-pass render ----------
tmp=$(mktemp -d)
make_header "$tmp" config-only
cat > "$tmp/.stages.tsv" <<'EOF'
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T10:00:00Z	2026-04-27T10:00:03Z	3000	ok
1	discovery	pass	2026-04-27T10:00:03Z	2026-04-27T10:00:06Z	3000	ok
2	pull-tanzu	pass	2026-04-27T10:00:06Z	2026-04-27T10:00:08Z	2000	ok
3	snapshot-eks	pass	2026-04-27T10:00:08Z	2026-04-27T10:00:10Z	2000	ok
4	merge	pass	2026-04-27T10:00:10Z	2026-04-27T10:00:11Z	1000	ok
5	push-rollout	pass	2026-04-27T10:00:11Z	2026-04-27T10:01:11Z	60000	ok
6	smoke	pass	2026-04-27T10:01:11Z	2026-04-27T10:01:20Z	9000	all 6 checks passed
EOF
bash "$RENDERER" "$tmp" > "$tmp/progress.md"
assert_contains "$tmp/progress.md" "Rollback" "rollback section is present"
assert_contains "$tmp/progress.md" "kubectl" "rollback contains kubectl command"
assert_contains "$tmp/progress.md" "rollout restart" "rollback contains rollout restart"
rm -rf "$tmp"

# ---------- Test 4: Full-mode all-pass renders extra artifact lines ----------
tmp=$(mktemp -d)
make_header "$tmp" full
cat > "$tmp/.stages.tsv" <<'EOF'
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T10:00:00Z	2026-04-27T10:00:03Z	3000	ok
1	discovery	pass	2026-04-27T10:00:03Z	2026-04-27T10:00:06Z	3000	ok
1a	volume-audit	pass	2026-04-27T10:00:06Z	2026-04-27T10:00:07Z	1000	audit recorded
1b	eks-backup	pass	2026-04-27T10:00:07Z	2026-04-27T10:01:00Z	53000	backup ok
2	pull-tanzu	pass	2026-04-27T10:01:00Z	2026-04-27T10:01:02Z	2000	ok
3	snapshot-eks	pass	2026-04-27T10:01:02Z	2026-04-27T10:01:04Z	2000	ok
4	merge	pass	2026-04-27T10:01:04Z	2026-04-27T10:01:05Z	1000	ok
4a	manifest	pass	2026-04-27T10:01:05Z	2026-04-27T10:02:00Z	55000	ok
4b	web-rename	pass	2026-04-27T10:02:00Z	2026-04-27T10:02:01Z	1000	renamed
4c	host-specific-diff	pass	2026-04-27T10:02:01Z	2026-04-27T10:02:02Z	1000	review-only
4d	web-tokens	pass	2026-04-27T10:02:02Z	2026-04-27T10:02:04Z	2000	3 token(s) copied
5	push-rollout	pass	2026-04-27T10:02:04Z	2026-04-27T10:03:04Z	60000	ok
5a	biweb-rollout	pass	2026-04-27T10:03:02Z	2026-04-27T10:04:02Z	60000	ok
6	smoke	pass	2026-04-27T10:04:02Z	2026-04-27T10:04:11Z	9000	all 8 checks passed
EOF
bash "$RENDERER" "$tmp" > "$tmp/progress.md"
assert_contains "$tmp/progress.md" "Result: ✅ PASS" "full-mode all-pass"
assert_contains "$tmp/progress.md" "Phase 1a" "full-mode includes phase 1a"
assert_contains "$tmp/progress.md" "Phase 1b" "full-mode includes phase 1b"
assert_contains "$tmp/progress.md" "Phase 4a" "full-mode includes phase 4a"
assert_contains "$tmp/progress.md" "Phase 4b" "full-mode includes phase 4b"
assert_contains "$tmp/progress.md" "Phase 4c" "full-mode includes phase 4c"
assert_contains "$tmp/progress.md" "Phase 4d" "full-mode includes phase 4d"
assert_contains "$tmp/progress.md" "Phase 5a" "full-mode includes phase 5a"
assert_contains "$tmp/progress.md" "manifest.tsv" "full-mode artifacts include manifest.tsv"
assert_contains "$tmp/progress.md" "eks-backup-libweb" "full-mode artifacts include eks-backup glob"
rm -rf "$tmp"

# ---------- Test 5: Full-mode fail lists 1a/1b etc in skipped remainder ----------
tmp=$(mktemp -d)
make_header "$tmp" full
cat > "$tmp/.stages.tsv" <<'EOF'
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T10:00:00Z	2026-04-27T10:00:03Z	3000	ok
1	discovery	pass	2026-04-27T10:00:03Z	2026-04-27T10:00:06Z	3000	ok
1a	volume-audit	pass	2026-04-27T10:00:06Z	2026-04-27T10:00:07Z	1000	ok
1b	eks-backup	fail	2026-04-27T10:00:07Z	2026-04-27T10:00:08Z	1000	tar pipe failed
EOF
bash "$RENDERER" "$tmp" > "$tmp/progress.md"
assert_contains "$tmp/progress.md" "Result: ❌ FAIL @ Phase 1b" "full-mode fail at 1b"
assert_contains "$tmp/progress.md" "⏸ skipped (prior failure)" "remaining phases marked skipped"
# Phases 2, 3, 4, 4a, 4b, 4c, 5, 5a, 6 should all appear as skipped
assert_contains "$tmp/progress.md" "Phase 4a" "phase 4a listed as skipped after 1b fail"
assert_contains "$tmp/progress.md" "Phase 5a" "phase 5a listed as skipped after 1b fail"
assert_contains "$tmp/progress.md" "Phase 6" "phase 6 listed as skipped after 1b fail"
rm -rf "$tmp"

# ---------- Test 6: config-only fail does NOT include full-mode phases in skipped list ----------
tmp=$(mktemp -d)
make_header "$tmp" config-only
cat > "$tmp/.stages.tsv" <<'EOF'
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T10:00:00Z	2026-04-27T10:00:03Z	3000	ok
1	discovery	fail	2026-04-27T10:00:03Z	2026-04-27T10:00:05Z	2000	no pod found
EOF
bash "$RENDERER" "$tmp" > "$tmp/progress.md"
assert_contains "$tmp/progress.md" "Result: ❌ FAIL @ Phase 1" "config-only fail at phase 1"
assert_not_contains "$tmp/progress.md" "Phase 1a" "config-only skipped list has no phase 1a"
assert_not_contains "$tmp/progress.md" "Phase 5a" "config-only skipped list has no phase 5a"
rm -rf "$tmp"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
