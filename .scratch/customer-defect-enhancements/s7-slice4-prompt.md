# Slice 4 — adoption, frozen evaluation, exposure-aware outcomes

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s7`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not bump VERSION/CHANGELOG.

Read first:
- `.scratch/customer-defect-enhancements/s7-contract.md` (Adoption and Evaluation)
- `scripts/lib/analytics/{metric,cohorts,predictors,findings,contrasts}.mjs`
- `scripts/test/analytics/fixtures/contrasts.mjs` (`goldenTwoByTwoRows`)

Create only:
- `skills/customer-defect-trends/scripts/lib/prevention/adoption.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/evaluate.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/adoption.test.mjs`
- `skills/customer-defect-trends/scripts/test/prevention/evaluate.test.mjs`
- fixtures under `scripts/test/prevention/fixtures/` if useful

Do not create write/dossier/metrics files. Do not modify slice 1–3 modules except imports.

Reuse `buildMetricRecord`, `withholdMetric`, `selectMatureMembers` / `cohortAgeDays`, `filterPreReleasePredictors`, `describeTwoByTwo`. Do not reimplement them. Freeze fixtures. Do not mutate inputs.

## Implement

`measureAdoption`, `measurePreventiveExecution`, `freezeEvaluation`, `measureRecurrence`, `compareOutcomes`, `labelEffectiveness`, `evaluateOutcomes`, `withholdCausalSavings` exactly as the contract.

## Tests (IDs in titles)

Must include:
- `QNT-16 Adoption denominator includes every eligible subsequent artifact; evaluation scope/exposure/window frozen before outcomes; incomparable exposure/composition and causal savings are withheld`
  - 5 eligible subsequent artifacts, 2 applied, 1 unknown: denominator count 5, numerator 2, unknown remains in the denominator (not dropped)
  - empty eligible list withholds adoption (`no-denominator`)
  - freeze refuses when outcomes already inspected
  - freeze refuses missing horizon/exposure unit/adoptionStart
  - evaluate without frozen evaluation → `evaluation-not-frozen`
  - frozen 60-day horizon is not retuned when a recurrence arrives at day 90
  - post-cutoff later tests/RCA measures are excluded via `filterPreReleasePredictors`
  - `compositionChange: true` or `exposureComparable: false` → comparison `not-evaluable` / `incomparable-exposure-or-composition` with causal savings withheld
  - golden 6/20 vs 4/80 adopted/comparison rows → RR 6, RD 25pp, `claimKind: 'association'`, causal savings null withheld
  - JSON of comparison/evaluate result must not match `/causal-savings|prevented-defect|caused|100%-prevented/i` except as a withheld reason string `causal-savings-not-estimated` / `prevented-defect-totals-not-estimated`

- `QNT-15 Completion and zero recurrence with insufficient exposure/immaturity cannot be labelled effective`
  - missing exposure → recurrence `inconclusive` / `insufficient-exposure`; effectiveness `inconclusive`; never `effective`/`prevented`
  - asOf before horizon → `immature-observation`; effectiveness `inconclusive`
  - mature zero recurrence is a computed 0 and still effectiveness `inconclusive`
  - historicalReuse or occurredAt before adoptionStart is excluded, not counted as later recurrence
  - independently observed later same-mechanism occurrence after adoptionStart does count
  - completion without verification/adoption → effectiveness `not-evaluable` reason `completion-is-not-effectiveness`
  - `withholdCausalSavings()` always null value with `causal-savings-not-estimated`

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/prevention skills/customer-defect-trends/scripts/test/analytics/predictors.test.mjs
```

Prevention tests plus existing predictor tests must pass. Modules < 200 lines. Functions < 50. Pure. No I/O except none.

When done, print: files created, test command output summary, any deviation from the contract.
