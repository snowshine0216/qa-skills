# Slice 2 — action-specific verification gates

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s7`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not bump VERSION/CHANGELOG.

Read first:
- `.scratch/customer-defect-enhancements/s7-contract.md` (Verification section is authority)
- existing `scripts/lib/prevention/{schema,approval}.mjs` and tests/fixtures

Create only:
- `skills/customer-defect-trends/scripts/lib/prevention/verify.mjs`
- optional split if verify.mjs would exceed 200 lines: `prevention/detection.mjs`, `prevention/process.mjs`, `prevention/repair.mjs` (thin dispatcher stays in `verify.mjs`)
- `skills/customer-defect-trends/scripts/test/prevention/verify.test.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/fixtures/replay.mjs` if useful

Do not modify schema/approval/gapMiner except to import them. Do not create trial/evaluate/write files.

Reuse `approveAction` from slice 1 to build approved fixture actions. Freeze fixtures. Do not mutate inputs.

## Implement

`verifyDetection`, `verifyProcessControl`, `verifyEvidenceRepair`, `verifyAction` exactly as the contract.

## Tests (IDs in titles)

Must include:
- `QNT-14 Detection replay, process rehearsal, and evidence repair use distinct gates; a model assertion cannot pass`
  - detection: recorded-check fails on faulty digest and passes on corrected counterpart with same checkId → `verified` / `detection-replay`
  - detection: omitted replay with `implemented: true` → `blocked` / `completion-is-not-verification`
  - detection: `source: 'model-assertion'` → `blocked` / `model-assertion-not-proof`
  - detection: missing artifact/digest/checkId → `blocked` / `replay-prerequisites-missing`
  - detection: both pass or inverted fail/pass → `inconclusive` / `replay-did-not-discriminate`
  - process execution-selection: recorded rehearsal with `previouslyMissedCheckSelected: true` → verified / `process-rehearsal` and `adoptionSeparate: true` even when `adoption` is null
  - process: later adoption must not be used as the verification result
  - signal-handling: `adverseSignalReachedDecision: true` verifies; false → `rehearsal-did-not-demonstrate`
  - evidence-repair: both identity and completeness restored with scope → `verified`, `kind: 'evidence-repair'`, `preventsDefects: false`
  - evidence-repair must not use detection-replay or process-rehearsal kinds
  - unapproved action → `approval-required`
  - `verifyAction` routes by `actionType`

Also: unapproved / unknown action type; do not mutate replay/rehearsal/restoration objects.

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/prevention
```

All prevention tests must pass (slice 1 + this slice). Modules < 200 lines. Functions < 50. Pure. No I/O.

When done, print: files created, test command output summary, any deviation from the contract.
