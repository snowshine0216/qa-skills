#!/usr/bin/env bats

@test "strategy-test Topic Map references strategy-object-inventory query" {
  run grep -q 'strategy-object-inventory' skills/strategy-test/SKILL.md
  [ "$status" -eq 0 ]
}
