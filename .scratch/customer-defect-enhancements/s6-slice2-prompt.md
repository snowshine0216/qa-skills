# Slice 2 — driver findings, uncertainty, counterevidence, fitted models disabled

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s6`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`.

Read first:
- `.scratch/customer-defect-enhancements/s6-contract.md`
- existing `scripts/lib/analytics/contrasts.mjs` and `scripts/test/analytics/contrasts.test.mjs`
- `scripts/test/analytics/fixtures/contrasts.mjs` (`goldenTwoByTwoRows`)

Create only:
- `skills/customer-defect-trends/scripts/lib/analytics/findings.mjs`
- `skills/customer-defect-trends/scripts/lib/analytics/models.mjs`
- `skills/customer-defect-trends/scripts/lib/analytics/wilson.mjs` only if findings.mjs would exceed 200 lines
- `skills/customer-defect-trends/scripts/test/analytics/findings.test.mjs`
- `skills/customer-defect-trends/scripts/test/analytics/models.test.mjs`

Do not modify `contrasts.mjs` return shapes. Wrap them. Do not create investigation files.

If slice 1 has already landed `investigation/schema.mjs`, import `FINDING_SCHEMA_VERSION` / `CLAIM_KINDS` from there. If that file does not exist yet, define `FINDING_SCHEMA_VERSION` and `claimKind: 'association'` as string literals matching the contract (`customer-defect-trends-driver-finding/v1`, `'association'`) inside findings.mjs — do not create schema.mjs yourself.

## findings.mjs

`describeTwoByTwo({ rows, interval })` and `describeTwoFactor({ rows, interval })` as the contract.

Reuse `twoByTwo` / `twoFactorInteraction`. Counterexample ids come from `row.id` (skip rows without id).

Wilson 95% with z=1.96 when `interval: 'wilson'`. Deterministic. No libraries.

## models.mjs

`fitDriverModel` always deferred / fitted-models-disabled / model null. Ignore input.

## Tests

Titles must include:
- `QNT-11 sparse/zero-event contrasts show interval or not-estimable state; two-factor interaction retains four joint groups; no causal wording from association status`
  - goldenTwoByTwoRows → table matches existing 6/14/4/76, p1=0.3, p0=0.05, RD=25, RR=6, claimKind association
  - JSON of finding does not match `/caused|causal|driver-ranked/i`
  - zero-reference (n01=0, n00>0) → table.status not-estimable, riskRatio null not Infinity
  - two-factor retains groups 00/01/10/11 and eight counts; additiveContrast still computed by twoFactorInteraction
- `INT-05 Driver denominator or exposure unavailable: withhold unsupported rate/causal claims; retain descriptive findings`
  - empty-group twoByTwo keeps four counts, p0/RD/RR null, status not-estimable reason empty-group, claimKind still association
- `QNT-13 Large association with failed CDA counterfactual proof remains an association`
  - this slice only asserts the finding side: RR=6 still has claimKind association (proof upgrade is slice 3). Include the ID in the title.
- counterexamples: rows with ids `a` (factor true outcome false) and `b` (factor false outcome true) appear in the named arrays
- wilson interval: for golden table, p1/p0 intervals are finite numbers with lo < hi, method wilson-score; default interval leaves method none-exact-census and null intervals
- `fitDriverModel` with a rich input still returns deferred / fitted-models-disabled / model null
- inputs not mutated

Keep existing `contrasts.test.mjs` passing.

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/analytics/findings.test.mjs skills/customer-defect-trends/scripts/test/analytics/models.test.mjs skills/customer-defect-trends/scripts/test/analytics/contrasts.test.mjs
```

Modules < 200 lines. Functions < 50. Pure. No I/O.

When done, print: files created, test command output summary, any deviation from the contract.
