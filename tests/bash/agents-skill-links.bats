#!/usr/bin/env bats

load 'helpers/test_helper'

EXPECTED_SKILLS=(
  automation-review
  build-inclusion
  confluence
  customer-defect-analysis
  customer-defect-triage
  defects-analysis
  eks-env
  github
  jenkins
  jira-cli
  playwright-cli
  qa-workflow
  qa-summary
  qa-test-explore
  qa-test-plan
  qa-test-run
  qa-wdio-author
  qa-wdio-fix-jobs
  strategy-knowledge
  strategy-object-inventory
  employee-review
  strategy-test
  k3s-env
)

CLAUDE_REQUIRED_SKILLS=(
  automation-review
  qa-workflow
  qa-test-plan
  qa-test-run
)

@test ".agents/skills contains exactly the approved skill links" {
  local actual
  local expected

  actual="$(find "$QA_SKILLS_ROOT/.agents/skills" -mindepth 1 -maxdepth 1 -exec basename {} \; | sort)"
  expected="$(printf '%s\n' "${EXPECTED_SKILLS[@]}" | sort)"

  [ "$actual" = "$expected" ]
}

@test "every approved entry is a repository-relative symlink to the canonical skill" {
  local skill_name
  local skill_link

  for skill_name in "${EXPECTED_SKILLS[@]}"; do
    skill_link="$QA_SKILLS_ROOT/.agents/skills/$skill_name"
    [ -L "$skill_link" ]
    [ "$(readlink "$skill_link")" = "../../skills/$skill_name" ]
    [ -f "$skill_link/SKILL.md" ]
  done
}

@test ".agents/skills contains no copied directories or files" {
  local non_links

  non_links="$(find "$QA_SKILLS_ROOT/.agents/skills" -mindepth 1 -maxdepth 1 ! -type l -print)"

  [ -z "$non_links" ]
}

@test ".claude/skills exposes the lean QA workflow" {
  local skill_name
  local skill_link

  for skill_name in "${CLAUDE_REQUIRED_SKILLS[@]}"; do
    skill_link="$QA_SKILLS_ROOT/.claude/skills/$skill_name"
    [ -L "$skill_link" ]
    [ "$(readlink "$skill_link")" = "../../skills/$skill_name" ]
    [ -f "$skill_link/SKILL.md" ]
  done

  [ ! -e "$QA_SKILLS_ROOT/.claude/skills/rca-orchestrator" ]
}
