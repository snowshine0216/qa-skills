# Slice 5 — snapshot write, compute integration, SKILL/layout

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s6`
You are an implementer. TDD. Do not commit. Do not write production campaign output. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not dispatch live CDA. Do not bump VERSION/CHANGELOG.

Read first:
- `.scratch/customer-defect-enhancements/s6-contract.md`
- existing `scripts/lib/analytics/{compute,write,paths}.mjs` and tests
- `docs/design/customer-defect-trends/structured-layout.md`
- `skills/customer-defect-trends/SKILL.md`

Create:
- `skills/customer-defect-trends/scripts/lib/investigation/paths.mjs`
- `skills/customer-defect-trends/scripts/lib/investigation/dossier.mjs`
- `skills/customer-defect-trends/scripts/lib/investigation/write.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/dossier.test.mjs`
- `skills/customer-defect-trends/scripts/test/investigation/write.test.mjs`

Extend (keep each file < 200 lines):
- `scripts/lib/analytics/compute.mjs` — add findings/investigation outputs
- `scripts/lib/analytics/write.mjs` — persist contrasts + investigation bundle when present
- `scripts/lib/analytics/paths.mjs` only if you must; prefer investigation/paths.mjs
- `scripts/test/analytics/compute.test.mjs` — additional A1 integration cases
- `docs/design/customer-defect-trends/structured-layout.md` — add investigation domain and snapshot files
- `skills/customer-defect-trends/SKILL.md` — one short paragraph that driver findings are descriptive associations; causal claims require validated CDA; fitted models disabled; first new investigation batch ≤5 families; fixture checks do not authorize live CDA

Reuse `sanitizeEvidenceText` from `evidence/sanitize.mjs`. Reuse slice 1–4 functions. Atomic JSON via `lib/json-io.mjs` `writeJsonAtomic`.

## paths.mjs

```js
export function investigationDir(snapshotRoot)
export function investigationHypothesesPath(snapshotRoot)
export function investigationFindingsPath(snapshotRoot)
export function investigationBatchPath(snapshotRoot)
export function investigationDossierPath(snapshotRoot, familyId) // reject unsafe familyId like analytics assertSafeMetricId
export function analyticsContrastsPath(snapshotRoot) // snapshots/<id>/analytics/contrasts.json
```

## dossier.mjs

`buildDriverDossier({ finding, claim, batch, hypothesis, evidence, names, familyId, costs, nextAction })`

Sanitize every string field via `sanitizeEvidenceText(text, names)`. Include eligible counts, effect sizes (RD/RR), uncertainty, counterexamples, proofStatus, claimKind, role, reuse action, costs, unresolved nextAction. Never claim causal savings.

## write.mjs

`writeInvestigationSnapshot(staging, bundle)` writes hypotheses/findings/batch/dossiers/contrasts atomically.
`readInvestigationSnapshot(snapshotRoot)` reads them back (missing files → null/[]).

Wire `writeAnalyticsSnapshot` to also write investigation when `analytics.investigation` or `analytics.findings` is present. Existing analytics-only writes must still pass.

## compute.mjs

When `input.contrastRows` present, set `findings.twoByTwo = describeTwoByTwo(...)` in addition to existing `contrasts.twoByTwo`.
When `input.hypotheses` / `input.investigation` present, pass through computed investigation object:
```
investigation: {
  hypotheses: freezeRegistry / gate results,
  findings,
  batch: summarizeBatch if input.investigation.batch provided,
  claims: classifyDriverClaim results if ledgers provided,
  models: fitDriverModel(input.modelInput),
}
```
Always attach `models: fitDriverModel()` so fitted models remain disabled even when not requested.
Do not change existing metric arithmetic. Existing compute tests must pass.

## Tests (IDs in titles)

dossier.test.mjs:
- `INT-04 Raw names/credentials/incident IDs enter a source: sanitization remains intact`
  - dossier evidence with password, Bearer token, `Acme Fixture Co`, `INC12345` is stripped
- `QNT-13` dossier for RR=6 + failed-counterfactual still has claimKind association and shows counterexamples
- large association with inconclusive mechanism remains inconclusive (proofStatus failed-counterfactual or inconclusive) despite riskRatio 6

write.test.mjs + compute.test.mjs:
- `QNT-07` / `QNT-08` future leakage / selected-only denominator blocked when computeAnalytics is given immature units or selected-only proofCoverage via eligibility
- `fitDriverModel` result on computeAnalytics.investigation.models is deferred
- same-snapshot pin: written investigation findings round-trip; no leakage of names/INC/SN
- existing QNT-12 write tests still pass

Do not start a fixture server. Do not write under the production Trends root.

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/analytics skills/customer-defect-trends/scripts/test/investigation skills/customer-defect-trends/scripts/test/delivery
```

That is Stage 6 A1. It must exit 0. Modules < 200 lines. Functions < 50.

When done, print: files created/changed, A1 command output summary, any deviation from the contract.
