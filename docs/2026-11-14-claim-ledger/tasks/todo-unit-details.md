# Todo: unit details, verify and author evidence, cost per feature

Spec `../SPEC-unit-details.md` · plan `plan-unit-details.md` (acceptance and verification per task
there). Branch `harness-scorecard-enhancements`. Each task: failing test → code → green → commit.

**State (2026-11-18):** Phase 1 committed (T1 9e93a7743, T2 653d8f571, T3 f93379e76, T4 69ce2a51d,
T5 be22a3810). Phase 2 in progress (2026-11-18, second session): T6 6171288f8, T7 687c1a71e, T8 9d9da4747,
T9 fd9d217ac (parked draft wired and removed), T10 954167695, T11 94cd1cd4a, T12 906622632,
T13 3aee8c2ca (+ 5d8e6fc9f JQL only names features Jira knows), T14 8855ec49c, T15 ea270ea3b;
security-review fixes 463b34ffb. Checkpoint B evidence below.

## Phase 1: RTT verify
- [x] T0 Jira-failure carry of verify rows (979f3589a)
- [x] T1 Verify units: reasons + title/feature in /api/rows
- [x] T2 Fallback panel: blocks only + count line
- [x] T3 strategy-test only: label, ignore evidence.json under rtt-verify
- [x] T4 Verify evidence (rtt-verify folders, served root)
- [x] T5 Sessions behind the spend, NO_USAGE explained

## Checkpoint A
- [x] Gate 2,985 pass; scratch collect (Jira timed out from this session, so T0 was exercised: session still joins both verify rows); RTT Spend $14.47, per-skill coverage 2 / 7 (5 verifies since 11-16 have no strategy-test session); screenshots `output/playwright/harness-scorecard/ud-rtt-*.png`, 0 console errors, no sideways scroll at 390 px
- [ ] Owner reviews the RTT tab

## Phase 2: New feature test
- [x] T6 Plan evidence (NOT_EVIDENCE_TARGET)
- [x] T7 Why for discovery coverage, plan approved, escape rate; defect feature keys
- [x] T8 PR → feature join (run PR, spec files, key/TC/branch; no-run PRs)
- [x] T9 author.merged = PRs; runs with no PR left out; reasons
- [x] T10 Contract coverage from PR files; TC purpose + spec path
- [x] T11 qa-wdio-author record-pr + SKILL.md rule; backfill commands for the owner
- [x] T12 Author evidence
- [x] T13 Customer escapes: escapes only + filter JQL
- [x] T14 By feature: per-skill cost, shared marker, All features = Spend
- [x] T15 Owner note per unit (loopback only, never moves a number)

## Checkpoint B
- [x] Gate: harness-scorecard, qa-test-plan, qa-test-run, qa-wdio-author, noBridgeSelector, run-receipt, qa-plans → 3,977 pass, 0 fail at 2987d23aa (after all review fixes)
- [x] Scratch real check (collect 2026-11-18 10:44 UTC, Jira read): author.merged 5 / 5 · 5 left out (25162, 25313, 25357, 25444, 25557); contract 15 / 15; plan evidence BCIN-6386 29 / 54 covered, sessions $8.45 (wrote the frozen draft), $10.85, $11.38; escape.rate 0 hits, 90 not listed, JQL of 6 features; discovery coverage 30 / 61 with reasons; By feature All features $286.29 = Spend; note saved and shown, 30 / 31 unchanged
- [x] Screenshots `output/playwright/harness-scorecard/ud-nft-*.png` (desktop + 390 px), 0 console errors, no sideways scroll
- [x] security-auditor: 0 Critical/High; Medium + 3 Low fixed (463b34ffb). test-engineer: 2 High join bugs + Mediums fixed (6e59d000e); code-reviewer: High + Mediums + Lows fixed (2987d23aa); re-collect after the fixes gives the same numbers
- [x] METRICS-CATALOG rows for author.merged and author.contract-coverage; answer-key amendment awaiting the owner's signature
