#!/usr/bin/env bats
# Proxy: runs skills/jira-cli/tests/jira-env-worktree.sh and passes through its
# exit code so the worktree .env resolution tests run under `npm run test:bash`.

load 'helpers/test_helper'

@test "jira-cli worktree .env resolution" {
    run bash "$QA_SKILLS_ROOT/skills/jira-cli/tests/jira-env-worktree.sh"
    assert_success
}
