#!/usr/bin/env bash
# The qa-browser-test RUN BOUNDARY, end to end through the resolver CLI.
#
# Before this, `run.sh --qa-plan ...` resolved to output/qa-browser-test/<KEY>,
# one directory per FEATURE. A second run silently continued the first one's
# directory, which is why six of the twenty directories on disk are hand-made
# backups (BCIN-8194.bak-20260724-preregen, BCED-4819-defect-driven, ...).
# Re-running BCIN-8194 for the backtest would have destroyed the very baseline
# the backtest exists to compare against.
#
# Driven through the resolver CLI rather than run.sh so the assertions are about
# the boundary rules and not about browser env, nvm or a QA plan on disk;
# run.sh's own wiring to these verbs is covered by tests/bash/*.bats.
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
CLI="${ROOT}/lib/run-trace/cli/resolveRunDir.mjs"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

# `pwd -P` because mktemp hands back /var/... on macOS while the resolver
# canonicalizes to /private/var/... — two spellings of one directory are two
# output trees, which is the trap lib/run-trace/paths.mjs exists to close.
SANDBOX="$(cd "$(mktemp -d)" && pwd -P)"
trap 'rm -rf "${SANDBOX}"' EXIT
export QA_SKILLS_MAIN_ROOT="${SANDBOX}"

KEY="BCIN-8194"
resolve() { node "${CLI}" --skill qa-browser-test --feature "${KEY}" "$@"; }
finalize() { node -e '
  const { readFileSync, writeFileSync } = await import("node:fs")
  const path = process.argv[1] + "/run.json"
  let run = {}
  try { run = JSON.parse(readFileSync(path, "utf8")) } catch {}
  writeFileSync(path, JSON.stringify({ ...run, finalized_at: new Date(0).toISOString() }))
' --input-type=module "$1"; }

# 1. A fresh start mints a run directory under runs/, not a bare feature dir.
first="$(resolve)"
[[ "${first}" == "${SANDBOX}/output/qa-browser-test/${KEY}/runs/"* ]] \
  || fail "fresh start did not mint under runs/: ${first}"
[[ -d "${first}" ]] || fail "minted run dir does not exist: ${first}"

# 2. A second fresh start over an UNFINALIZED run is REFUSED, not forked. This
#    is the whole bug: it used to silently reuse the directory.
set +e
second_out="$(resolve 2>&1)"
second_rc=$?
set -e
[[ "${second_rc}" -eq 3 ]] || fail "fresh start over an unfinalized run should exit 3, got ${second_rc}"
printf '%s' "${second_out}" | grep -q -- '--resume' \
  || fail "refusal must print the resume command, got: ${second_out}"

# 3. The refused attempt left the first run untouched — no second directory.
count="$(find "${SANDBOX}/output/qa-browser-test/${KEY}/runs" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d ' ')"
[[ "${count}" -eq 1 ]] || fail "refusal created a directory anyway (${count} runs exist)"

# 4. --resume reuses that same run rather than minting.
resumed="$(resolve --resume)"
[[ "${resumed}" == "${first}" ]] || fail "--resume returned '${resumed}', expected '${first}'"

# 5. Once finalized, a fresh start mints a SECOND run and leaves the first alone.
#    This is what makes each backtest persist.
finalize "${first}"
printf 'baseline\n' > "${first}/marker.txt"
second="$(resolve)"
[[ "${second}" != "${first}" ]] || fail "second run reused the finalized first run"
[[ -f "${first}/marker.txt" ]] || fail "minting a second run disturbed the first"
count="$(find "${SANDBOX}/output/qa-browser-test/${KEY}/runs" -mindepth 1 -maxdepth 1 -type d | wc -l | tr -d ' ')"
[[ "${count}" -eq 2 ]] || fail "expected 2 run directories, found ${count}"

# 6. Two unfinalized runs make --resume refuse and demand --run-id, rather than
#    guessing which one the operator meant.
third_dir="${SANDBOX}/output/qa-browser-test/${KEY}/runs/20260101T000000Z-deadbeef"
mkdir -p "${third_dir}"
printf '{"run_id":"%s","finalized_at":null}\n' "${KEY}" > "${third_dir}/run.json"
set +e
ambiguous_out="$(resolve --resume 2>&1)"
ambiguous_rc=$?
set -e
[[ "${ambiguous_rc}" -eq 3 ]] || fail "ambiguous --resume should exit 3, got ${ambiguous_rc}"
printf '%s' "${ambiguous_out}" | grep -q -- '--run-id' \
  || fail "ambiguous refusal must demand --run-id, got: ${ambiguous_out}"

# 7. --run-id resolves the ambiguity it just refused on.
named="$(resolve --resume --run-id 20260101T000000Z-deadbeef)"
[[ "${named}" == "${third_dir}" ]] || fail "--run-id returned '${named}', expected '${third_dir}'"

# 8. Runs land under the MAIN root, never a worktree root.
[[ "${first}" == "${SANDBOX}/"* ]] || fail "run dir escaped the configured main root: ${first}"

printf 'PASS: qa_browser_run_boundary (8 assertions)\n'
