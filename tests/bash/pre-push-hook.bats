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

# Both files spell the suites as bare `<dir>/tests/` paths — the hook in a
# bash array, the workflow in a line-continued `npx vitest run`. One regex
# reads both, which is the point: a list that can only be compared by eye is a
# list that drifts.
#
# Scoped to the declaration BLOCK in each file rather than run over the whole
# file. Both carry prose naming other suite directories — the workflow's header
# names `lib/strategy-test/tests/` as an example of a path that flakes — and a
# whole-file grep would read those as scope and report a drift that is a
# sentence.
suites_in() {
    sed -n "$2" "$1" | grep -oE '(^|[[:space:]])[a-z][a-z0-9/-]*tests/' | tr -d '[:space:]' | sort -u
}

hook_suites() { suites_in "$(HOOK)" '/^SUITES=(/,/^)/p'; }
workflow_suites() { suites_in "$(WORKFLOW)" '/npx vitest run/,$p'; }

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

@test "the hook names all four measured suites" {
    local suites
    suites="$(hook_suites)"
    [[ "$suites" == *"lib/tests/"* ]]
    [[ "$suites" == *"lib/run-trace/tests/"* ]]
    [[ "$suites" == *"test-support/tests/"* ]]
    [[ "$suites" == *"tools/run-dashboard/tests/"* ]]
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
