# Slice 3 — one active trial, revision, claim withdrawal

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s7`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not bump VERSION/CHANGELOG.

Read first:
- `.scratch/customer-defect-enhancements/s7-contract.md` (Trial lifecycle / Revise / Withdraw)
- existing `scripts/lib/prevention/{schema,approval,gapMiner}.mjs`

Create only:
- `skills/customer-defect-trends/scripts/lib/prevention/trial.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/revise.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/withdraw.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/trial.test.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/revise.test.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/withdraw.test.mjs`

Do not create verify/evaluate/write files. Do not modify slice 1 modules except imports.

Reuse `approveAction` and `digestOf`. Freeze fixtures. Do not mutate `actions` / `candidate` / `action`.

## Implement

`listQueue`, `startTrial`, `chainTrial`, `isMaterialScopeChange`, `reviseAction`, `withdrawClaim` exactly as the contract.

Budget requires `scope`, finite `effort` > 0, finite `timeBudget` > 0, parseable ISO `checkpoint`.

Evidence-repair is not a preventive-control trial and must not occupy `active`.

## Tests (IDs in titles)

Must include:
- `QNT-15 One-active-trial guard, effort/checkpoint prerequisites, renewed approval for material scope changes, and history-preserving claim withdrawal`
  - starting a second preventive trial while one is active → `started: false`, `reason: 'one-active-trial'`, original remains active, candidate stays backlog
  - missing effort or checkpoint → `budget-checkpoint-required`
  - unapproved candidate → `approval-required`
  - evidence-repair start → `evidence-repair-not-a-trial` and does not set `active`
  - authority-unavailable candidate → `authority-unavailable`, `recommendation: true`, slot free
  - valid start records budget/checkpoint and `trialStatus: 'active'`
  - `chainTrial` always `chained: false` / `no-automatic-trial-chaining`
  - material scope change without approval bound to the new version/digest → `renewed-approval-required`
  - material change with renewed sole-user approval succeeds; previous version remains in `history`
  - intended-check-only change is not material
  - withdraw with `contradictory-replay` (and the other WITHDRAWAL_REASONS) sets `state: 'withdrawn'` and keeps prior approval/proposal in `history`
  - unknown withdrawal reason refused
  - `listQueue` returns at most one active preventive action and a visible backlog

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/prevention
```

All prevention tests must pass. Modules < 200 lines. Functions < 50. Pure. No I/O.

When done, print: files created, test command output summary, any deviation from the contract.
