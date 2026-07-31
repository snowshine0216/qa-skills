# BCIN-8194 Stage 1 Eyeball Evidence

Captured on 2026-07-31 after the Stage 1 focused gate passed.

## Fan-out manifests

| Phase | Manifest |
|---|---|
| Phase 1 | `.orch-phase1-manifest.json` |
| Phase 4c | `.orch-phase4c-manifest.json` |

The regression dispatches both fan-outs into one directory, then reads both JSON
documents back and verifies that each retains its own request body.

## Immutable Phase 5 round tree

Each Phase 5a round has this independently named material set:

```text
phase5a_review_output_rN.md
phase5a_refactor_output_rN.md
context/review_notes_BCIN-ROUND-TEST_phase5a_rN.md
context/review_delta_BCIN-ROUND-TEST_phase5a_rN.md
drafts/qa_plan_phase5a_rN.md
coverage_preservation_audit_phase5a_rN.json
```

The monotonicity regression expands `N = 1, 2, 3, 4`, asserts cost attempts
`[1, 2, 3, 4]`, and proves that all 24 material paths are unique. Phase 5b uses
the same contract with `checkpoint_audit` and `checkpoint_delta` artifact names.
A successfully completed Phase 5b reconciliation writes an adjacent
`qa_plan_phase5b_rN_reconciled.md.accepted.json` marker last; disk recovery
ignores an orphaned reconciled sibling without that marker.

## Three-resume trace

The real-file integration test records this sequence in `trace.jsonl`:

```text
qa-reviewer  dispatched
qa-reviewer  completed
qa-refactor  dispatched
qa-refactor  completed
```

The reviewer and refactor rows fold into two distinct call IDs. The second
resume emits the `qa-refactor` manifest; post-validation begins only after the
third resume observes its completed output.

## Failure recovery

Validation failures and non-accept no-diff halts archive the complete immutable
round set—reviewer output, refactor output, notes, delta, draft, and preservation
sidecar—to `.rejected-<timestamp>` siblings. A subsequent resume advances to the
next round rather than overwriting or re-validating poisoned cached material.

## Automated proof

```text
Test Files  14 passed (14)
Tests       233 passed (233)
```
