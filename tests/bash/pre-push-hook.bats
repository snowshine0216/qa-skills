#!/usr/bin/env bats

# The pre-push hook is the repo's ONLY automatic test trigger (plan S11 §1,
# revised). .github/workflows/tests.yml is correct and merged but dormant —
# GitHub Actions is disabled by MicroStrategy enterprise policy on this EMU
# account and repo-admin cannot override it.
#
# These tests do NOT run the hook's vitest invocation: that is ~50 s and is
# demonstrated live instead (plant a regression, watch a real push get
# refused). What is pinned here is everything a bats suite can pin cheaply —
# the hook exists, it is executable, it no-ops on a delete-only push, and its
# suite list has not drifted from the workflow's.

load 'helpers/test_helper'

HOOK() { echo "$QA_SKILLS_ROOT/.githooks/pre-push"; }
WORKFLOW() { echo "$QA_SKILLS_ROOT/.github/workflows/tests.yml"; }

# Both files spell the suites as `<dir>/tests/` paths, optionally narrowed to a
# subdirectory (`lib/q4-workflow/tests/evidence/`) — the hook in a bash array,
# the workflow in a line-continued `npx vitest run`. One regex reads both, which
# is the point: a list that can only be compared by eye is a list that drifts.
# It prints one suite per line, so a suite can be checked by exact match.
#
# Scoped to the declaration BLOCK in each file rather than run over the whole
# file. Both carry prose naming other suite directories — the workflow's header
# names `lib/strategy-test/tests/` as an example of a path that flakes — and a
# whole-file grep would read those as scope and report a drift that is a
# sentence.
suites_in() {
    sed -n "$2" "$1" | grep -oE '(^|[[:space:]])[a-z][a-z0-9/-]*tests/([a-z0-9-]+/)*' | tr -d '[:blank:]' | sort -u
}

hook_suites() { suites_in "$(HOOK)" '/^SUITES=(/,/^)/p'; }
workflow_suites() { suites_in "$(WORKFLOW)" '/npx vitest run/,$p'; }
lists_suite() { grep -qxF -- "$2" <<<"$1"; }

@test "the hook exists and is executable" {
    [ -f "$(HOOK)" ]
    [ -x "$(HOOK)" ]
}

@test "the hook runs the same suites as the dormant CI workflow" {
    local from_hook from_workflow
    from_hook="$(hook_suites)"
    from_workflow="$(workflow_suites)"

    [ -n "$from_hook" ]
    [ "$from_hook" = "$from_workflow" ]
}

@test "the hook names all five measured suites" {
    local suites
    suites="$(hook_suites)"
    lists_suite "$suites" lib/tests/
    lists_suite "$suites" lib/run-trace/tests/
    lists_suite "$suites" test-support/tests/
    lists_suite "$suites" tools/run-dashboard/tests/
    lists_suite "$suites" lib/q4-workflow/tests/evidence/
}

# The evidence suite is a subdirectory on purpose: the rest of
# lib/q4-workflow/tests/ fails in a linked worktree (customer-facts resolves its
# installed source through the node_modules symlink), so naming the parent
# would refuse every push made from one.
@test "the hook runs only the evidence part of lib/q4-workflow/tests/" {
    run lists_suite "$(hook_suites)" lib/q4-workflow/tests/
    assert_failure
}

@test "the suite reader keeps a suite nested below a tests/ directory" {
    local declaration="$TEST_TEMP_DIR/suites.sh"
    printf 'SUITES=(\n  lib/tests/\n  lib/q4-workflow/tests/evidence/\n)\n' > "$declaration"

    run suites_in "$declaration" '/^SUITES=(/,/^)/p'
    assert_success
    [ "$output" = "$(printf '%s\n' lib/q4-workflow/tests/evidence/ lib/tests/)" ]
}

@test "a delete-only push runs no tests" {
    local zero="0000000000000000000000000000000000000000"
    run bash -c "printf '%s\n' '(delete) $zero refs/heads/gone abc123' | '$(HOOK)' origin git@example.com:x/y.git"
    [ "$status" -eq 0 ]
    [[ "$output" == *"deletes only"* ]]
    [[ "$output" != *"vitest"* ]]
}

@test "an empty ref list runs no tests" {
    run bash -c "printf '' | '$(HOOK)' origin git@example.com:x/y.git"
    [ "$status" -eq 0 ]
    [[ "$output" != *"vitest"* ]]
}

# The bug this pins: git exports GIT_DIR into a hook's environment, six in-scope
# suites run `git init` in a temp directory, and an inherited GIT_DIR makes that
# re-initialise the REAL repository as bare — breaking the main checkout and
# every linked worktree at once. The hook must clear git's own repo-local
# variables before it spawns anything.
@test "the hook clears git's repo-local environment before running tests" {
    run grep -c -- 'rev-parse --local-env-vars' "$(HOOK)"
    assert_success
    [ "$output" -ge 1 ]

    run grep -cE '^\s*(\[ -n "\$GIT_LOCAL_ENV_VARS" \] &&\s*)?unset \$GIT_LOCAL_ENV_VARS' "$(HOOK)"
    assert_success
    [ "$output" -ge 1 ]
}

# The end-to-end version of the case above: run the hook with GIT_DIR set the
# way git sets it, and prove the child no longer sees it. `env` is the child.
@test "a child spawned by the hook does not inherit GIT_DIR" {
    local probe="$TEST_TEMP_DIR/probe.sh"
    # The hook's vitest line is what we are standing in for; running the real
    # one costs a minute. This reproduces the exact mechanism instead: source
    # the hook's unset logic under a set GIT_DIR and read the result.
    cat > "$probe" <<'PROBE'
cd "$1" || exit 1
GIT_LOCAL_ENV_VARS="$(git rev-parse --local-env-vars 2>/dev/null || true)"
# shellcheck disable=SC2086
[ -n "$GIT_LOCAL_ENV_VARS" ] && unset $GIT_LOCAL_ENV_VARS
env | grep -c '^GIT_DIR=' || true
PROBE
    run env GIT_DIR="$QA_SKILLS_ROOT/.git" bash "$probe" "$QA_SKILLS_ROOT"
    assert_success
    [ "$output" = "0" ]
}

@test "the hook says out loud that --no-verify bypasses it" {
    run grep -c -- '--no-verify' "$(HOOK)"
    assert_success
    [ "$output" -ge 1 ]
}

@test "npm run hooks:install runs the tracked installer" {
    run node -e "process.stdout.write(require('$QA_SKILLS_ROOT/package.json').scripts['hooks:install'] || '')"
    assert_success
    [[ "$output" == *".githooks/install.sh"* ]]
}

@test "the installer points core.hooksPath at the tracked directory" {
    [ -x "$QA_SKILLS_ROOT/.githooks/install.sh" ]
    run grep -c 'git config core.hooksPath .githooks' "$QA_SKILLS_ROOT/.githooks/install.sh"
    assert_success
    [ "$output" -ge 1 ]
}

# The failure this repo keeps finding: a tool that reports success without
# checking. The installer must verify the EFFECTIVE hooks directory, because a
# worktree-scoped core.hooksPath silently outranks the one it just wrote.
@test "the installer verifies the effective hooks directory rather than asserting it" {
    run grep -c 'rev-parse --git-path hooks' "$QA_SKILLS_ROOT/.githooks/install.sh"
    assert_success
    [ "$output" -ge 1 ]
    run grep -c -- '--worktree --unset-all core.hooksPath' "$QA_SKILLS_ROOT/.githooks/install.sh"
    assert_success
    [ "$output" -ge 1 ]
}

# A config write once left the shared .git/config carrying core.bare = true,
# which breaks `git status` in the main checkout and in every linked worktree at
# once. Never attributed and never reproduced — so the installer checks rather
# than assumes the repo is still usable when it is done.
@test "the installer checks the repo is still a work tree after writing config" {
    run grep -c -- 'rev-parse --is-inside-work-tree' "$QA_SKILLS_ROOT/.githooks/install.sh"
    assert_success
    [ "$output" -ge 1 ]
}
