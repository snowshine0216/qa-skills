# Slice 1 — hypothesis registry, source gates, contrast eligibility

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s6`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`.

Read first:
- `.scratch/customer-defect-enhancements/s6-contract.md` (authority for IDs, signatures, return shapes)
- `docs/agents/skill-layout.md`
- existing `scripts/lib/analytics/{cohorts,predictors,contrasts}.mjs` and their tests

Create only:
- `skills/customer-defect-trends/scripts/lib/investigation/schema.mjs`
- `skills/customer-defect-trends/scripts/lib/investigation/hypotheses.mjs`
- `skills/customer-defect-trends/scripts/lib/analytics/eligibility.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/schema.test.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/hypotheses.test.mjs`
- `skills/customer-defect-trends/scripts/test/analytics/eligibility.test.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/fixtures/hypotheses.mjs` if useful
- `skills/customer-defect-trends/scripts/test/analytics/fixtures/eligibility.mjs` if useful

Do not create other investigation files (cda, batch, write, dossier). Do not modify `contrasts.mjs`.

## schema.mjs

Export the version constants, `HYPOTHESIS_IDS`, `HYPOTHESIS_GATE_STATUSES`, `CLAIM_KINDS`, `PROOF_STATUSES`, `CDA_REUSE_ACTIONS`, `BATCH_STOP_REASONS`, `FITTED_MODEL_STATUS`, `FITTED_MODEL_REASON` exactly as the contract.

## hypotheses.mjs

Implement `hypothesisRegistry`, `gateHypothesis`, `freezeRegistry` exactly as the contract. Registry rows must include `id`, `factors`, `outcome`, `requiredSources`, `exploratory: false`.

Tests (IDs in titles):
- four frozen ids match `HYPOTHESIS_IDS` and none is exploratory
- missing required source → `not-evaluable` / `missing-source` (this is the "missing-source hypotheses stay not evaluable" A1 gate)
- all required sources present → `evaluable`
- `freezeRegistry` with `inspectedOutcomes: true` refuses freeze
- `freezeRegistry` without inspected outcomes returns frozen registry bound to cohort/window
- do not mutate the sources object

## eligibility.mjs

Implement `selectEligibleContrastUnits` exactly as the contract. Reuse `selectMatureMembers` and `filterPreReleasePredictors`. Do not reimplement them.

Tests must include these titles:
- `QNT-07 immature cohort or incomplete surveillance cannot be an eligible mature negative outcome`
  - 10-day-old unit at asOf cannot join 90-day mature eligible set; its outcome cannot remain `no-known-escape`
  - missing `observedThrough` is unresolved, not a negative
- `QNT-08 later repair/RCA/regression-test data are rejected as pre-release predictors`
  - factor measure with `availableAt` after cutoff is excluded with reason `post-cutoff-predictor`
  - mtime-only / missing availableAt excluded with `missing-availableAt`
- `QNT-10 selected-only CDA cases cannot be a population driver denominator`
  - omitted `proofCoverage` or `'selected-only'` → status `not-evaluable`, reason `selected-only-denominator`, eligible `[]`
  - `proofCoverage: 'census'` with mature units proceeds
- inputs frozen/unmutated

Use ISO timestamps. Freeze fixture objects.

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/investigation/schema.test.mjs skills/customer-defect-trends/scripts/test/investigation/hypotheses.test.mjs skills/customer-defect-trends/scripts/test/analytics/eligibility.test.mjs skills/customer-defect-trends/scripts/test/analytics/cohorts.test.mjs skills/customer-defect-trends/scripts/test/analytics/predictors.test.mjs
```

All must pass. Modules < 200 lines. Functions < 50. Pure. No I/O.

When done, print: files created, test command output summary, any deviation from the contract.
