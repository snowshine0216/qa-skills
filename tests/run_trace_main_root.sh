#!/usr/bin/env bash
# The MAIN-worktree-root resolver, shared by every skill's common.sh.
#
# GAP 0b, twice: deriving the output root from module location made every linked
# worktree write its own output/ tree, so deleting the worktree destroyed the
# runs. qa-plan-orchestrator fixed it in S0 by adding main_repo_root() to its own
# common.sh. qa-browser-test still had the module-location form
# (`REPO_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"`), which is why BCIN-8194's
# events.jsonl records manifest paths under .claude/worktrees/.
#
# Copying the function a second time would leave two implementations of one rule
# in bash and a third in node. paths.mjs's own header warns about exactly that,
# so the bash side is ONE file both skills source.
#
# These assertions are only meaningful from inside a LINKED WORKTREE, where the
# main root and the current root differ. Run from the main checkout they still
# pass, but they prove much less — so the script says which mode it ran in.
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

MAIN_ROOT_SH="${ROOT}/lib/run-trace/mainRoot.sh"
[[ -f "${MAIN_ROOT_SH}" ]] || fail "missing shared resolver: ${MAIN_ROOT_SH}"
# shellcheck source=/dev/null
source "${MAIN_ROOT_SH}"

GIT_PARENT="$(cd "$(dirname "$(git -C "${ROOT}" rev-parse --path-format=absolute --git-common-dir)")" && pwd -P)"
if qa_skills_is_managed_checkout "${GIT_PARENT}"; then
  # Standalone managed clone: git-common-dir parent is the clone, not the data root.
  EXPECTED="$(qa_skills_main_repo_root "${ROOT}")"
  [[ "${EXPECTED}" != "${GIT_PARENT}" ]] \
    || fail "managed clone ${GIT_PARENT} must not be the data root"
  printf 'mode: MANAGED CLONE (primary=%s clone=%s)\n' "${EXPECTED}" "${ROOT}"
elif [[ "${GIT_PARENT}" == "${ROOT}" ]]; then
  EXPECTED="${GIT_PARENT}"
  printf 'mode: MAIN CHECKOUT (main root == current root; the worktree case is not exercised)\n'
else
  EXPECTED="${GIT_PARENT}"
  printf 'mode: LINKED WORKTREE (main=%s current=%s)\n' "${EXPECTED}" "${ROOT}"
fi

# 1. The shared resolver answers the main root.
got="$(qa_skills_main_repo_root "${ROOT}")"
[[ "${got}" == "${EXPECTED}" ]] || fail "shared resolver returned '${got}', expected '${EXPECTED}'"

# 2. It is not fooled by being called from a nested subdirectory.
got_nested="$(qa_skills_main_repo_root "${ROOT}/skills/qa-browser-test/scripts")"
[[ "${got_nested}" == "${EXPECTED}" ]] || fail "nested cwd returned '${got_nested}', expected '${EXPECTED}'"

# 3. An explicit override wins, so a caller can always resolve out of a mess.
got_override="$(QA_SKILLS_MAIN_ROOT=/tmp bash -c \
  'source "$1"; printf "%s" "${QA_SKILLS_MAIN_ROOT:-$(qa_skills_main_repo_root "$2")}"' _ "${MAIN_ROOT_SH}" "${ROOT}")"
[[ "${got_override}" == "/tmp" ]] || fail "QA_SKILLS_MAIN_ROOT override ignored (got '${got_override}')"

# 4. qa-browser-test's common.sh resolves its output root under the MAIN root.
#    This is the regression: before the fix it answered the worktree root.
qbt_root="$(bash -c 'source "$1" >/dev/null 2>&1; printf "%s" "${RUNS_ROOT}"' _ \
  "${ROOT}/skills/qa-browser-test/scripts/lib/common.sh")"
[[ "${qbt_root}" == "${EXPECTED}/output/qa-browser-test" ]] \
  || fail "qa-browser-test RUNS_ROOT is '${qbt_root}', expected '${EXPECTED}/output/qa-browser-test'"

# 5. The two skills agree on the root. They write sibling trees under one
#    output/ dir, so a disagreement means one of them is stranding runs.
qpo_root="$(bash -c 'source "$1" >/dev/null 2>&1; printf "%s" "${RUNS_ROOT}"' _ \
  "${ROOT}/skills/qa-plan-orchestrator/scripts/lib/common.sh")"
[[ "${qpo_root}" == "${EXPECTED}/output/qa-plan-orchestrator" ]] \
  || fail "qa-plan-orchestrator RUNS_ROOT is '${qpo_root}', expected '${EXPECTED}/output/qa-plan-orchestrator'"

# 6. bash and node agree. Two resolvers for one rule is how the trees split, and
#    macOS makes it concrete: git answers /private/var/... while a filesystem
#    walk from /var/... answers /var/..., and two spellings are two output trees.
node_root="$(cd "${ROOT}" && node -e '
  const { resolveMainRepoRoot } = await import("./lib/run-trace/paths.mjs")
  process.stdout.write(resolveMainRepoRoot())
' --input-type=module)"
[[ "${node_root}" == "${EXPECTED}" ]] || fail "node resolved '${node_root}', bash expected '${EXPECTED}'"

# 7. qa-browser-test keeps CODE_ROOT worktree-local. Conflating the two makes a
#    worktree execute the main checkout's older code.
qbt_code="$(bash -c 'source "$1" >/dev/null 2>&1; printf "%s" "${CODE_ROOT}"' _ \
  "${ROOT}/skills/qa-browser-test/scripts/lib/common.sh")"
[[ "${qbt_code}" == "${ROOT}" ]] || fail "qa-browser-test CODE_ROOT is '${qbt_code}', expected '${ROOT}'"

# 8. A standalone clone under .grok/worktrees is not the data root. Build a
#    real temp git repo + fixture DB so this assertion does not depend on the
#    live home DB or on ROOT itself being managed.
managed_sandbox="$(mktemp -d "${TMPDIR:-/tmp}/run-trace-managed-XXXXXX")"
cleanup_managed() { rm -rf "${managed_sandbox}"; }
trap cleanup_managed EXIT
managed_primary="$(mkdir -p "${managed_sandbox}/primary" && cd "${managed_sandbox}/primary" && pwd -P)"
managed_clone="$(mkdir -p "${managed_sandbox}/.grok/worktrees/repo/clone" && cd "${managed_sandbox}/.grok/worktrees/repo/clone" && pwd -P)"
git -C "${managed_primary}" init -q -b main
git -C "${managed_primary}" config user.email 'test@example.com'
git -C "${managed_primary}" config user.name 'Test'
printf 'ok\n' > "${managed_primary}/VERSION"
git -C "${managed_primary}" add -A
git -C "${managed_primary}" commit -qm init
git -C "${managed_clone}" init -q -b main
git -C "${managed_clone}" config user.email 'test@example.com'
git -C "${managed_clone}" config user.name 'Test'
printf 'ok\n' > "${managed_clone}/VERSION"
git -C "${managed_clone}" add -A
git -C "${managed_clone}" commit -qm init
managed_db="${managed_sandbox}/worktrees.db"
sqlite3 "${managed_db}" "CREATE TABLE worktrees (path TEXT UNIQUE NOT NULL, source_repo TEXT NOT NULL);"
sqlite3 "${managed_db}" "INSERT INTO worktrees (path, source_repo) VALUES ('${managed_clone}', '${managed_primary}');"
got_managed="$(GROK_WORKTREES_DB="${managed_db}" qa_skills_main_repo_root "${managed_clone}")"
[[ "${got_managed}" == "${managed_primary}" ]] \
  || fail "managed clone resolved '${got_managed}', expected '${managed_primary}'"

empty_db="${managed_sandbox}/empty.db"
sqlite3 "${empty_db}" "CREATE TABLE worktrees (path TEXT UNIQUE NOT NULL, source_repo TEXT NOT NULL);"
managed_err="${managed_sandbox}/fail-closed.err"
if got_closed="$(GROK_WORKTREES_DB="${empty_db}" qa_skills_main_repo_root "${managed_clone}" 2>"${managed_err}")"; then
  fail "managed clone without source should fail, got '${got_closed}'"
fi
grep -q 'MAIN_ROOT_MANAGED_CHECKOUT' "${managed_err}" \
  || fail "fail-closed stderr missing MAIN_ROOT_MANAGED_CHECKOUT: $(cat "${managed_err}")"
grep -q 'QA_SKILLS_MAIN_ROOT' "${managed_err}" \
  || fail "fail-closed stderr missing QA_SKILLS_MAIN_ROOT: $(cat "${managed_err}")"
grep -q "${managed_clone}" "${managed_err}" \
  || fail "fail-closed stderr missing clone path: $(cat "${managed_err}")"

printf 'PASS: run_trace_main_root (9 assertions)\n'
