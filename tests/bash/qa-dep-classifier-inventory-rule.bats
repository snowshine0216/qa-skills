#!/usr/bin/env bats

@test "qa-dep-classifier (.claude) documents the source:inventory rule" {
  run grep -q 'source.*inventory' .claude/agents/qa-dep-classifier.agent.md
  [ "$status" -eq 0 ]
  run grep -q 'reused_from_inventory' .claude/agents/qa-dep-classifier.agent.md
  [ "$status" -eq 0 ]
}

@test "qa-dep-classifier (.github) mirror carries the source:inventory rule" {
  run grep -q 'reused_from_inventory' .github/agents/qa-dep-classifier.agent.md
  [ "$status" -eq 0 ]
}
