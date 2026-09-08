# Slice 4 — five-family batch, numeric limits, stop/resume, no auto-chain

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s6`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not dispatch live CDA.

Read first:
- `.scratch/customer-defect-enhancements/s6-contract.md`
- `skills/customer-defect-trends/scripts/lib/investigation/schema.mjs` (slice 1)
- `skills/customer-defect-trends/scripts/lib/review/family.mjs` (QNT-10 purposive CDA is not an audit sample)

Create only:
- `skills/customer-defect-trends/scripts/lib/investigation/select.mjs`
- `skills/customer-defect-trends/scripts/lib/investigation/batch.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/select.test.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/batch.test.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/fixtures/batch.mjs` if useful

Do not modify review/family.mjs. Do not create write/dossier/cda files.

## select.mjs

`MAX_NEW_FAMILIES = 5` and `selectInvestigationBatch` as the contract.

## batch.mjs

`bindRunPolicy`, `advanceCase`, `summarizeBatch`, `estimatePopulationRisk` as the contract.

## Tests (IDs in titles)

- `QNT-10 Family-separated development/calibration/audit prevent leakage; purposive CDA cases cannot estimate population accuracy or risk`
  - `estimatePopulationRisk` always not-evaluable / `purposive-cda-not-population-sample` / value null, even with 5 proven cases
  - selected denominator is `purposive-investigation`, not an audit sample
  - keep existing review/family.test.mjs passing (run it)
- five-family cap: 8 ranked families → exactly 5 familyIds; never 6
- include challenging (`hypothesisAlignment: 'challenges-leading'`) and evidence-poor (`evidenceRichness: 'poor'`) when eligible, even if they are not top-ranked; if cap would be exceeded, drop a convenient confirmation first
- distinct complaint scopes retained: one family with two scopeIds keeps both complaints
- `bindRunPolicy` without numeric limits (missing, zero, or negative source/query/attempt/timeMs) → dispatch false, reason `numeric-limits-required`
- declared numeric limits → dispatch true, limits echoed, stopReasons are the contract list
- `advanceCase` stop on proof / contradicted / blocked / budget-exhausted; stopped true
- resume without newEvidence/changedHypothesis/budgetExtension → resume-not-allowed
- resume with newEvidence true proceeds (`resumed: true` or status no longer stopped-without-progress)
- `summarizeBatch` exposes selected/completed/proven/contradicted/inconclusive/blocked counts each with a named denominator
- `nextBatch` is `review-required` and `chain` is false (no automatic batch chaining)
- inputs not mutated

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/investigation/select.test.mjs skills/customer-defect-trends/scripts/test/investigation/batch.test.mjs skills/customer-defect-trends/scripts/test/review/family.test.mjs
```

Modules < 200 lines. Functions < 50. Pure. No I/O.

When done, print: files created, test command output summary, any deviation from the contract.
