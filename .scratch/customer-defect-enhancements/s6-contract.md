# Stage 6 investigation and driver-comparison contract

Shared API for quantified driver comparisons and CDA-connected causal investigation. Implementers must not invent competing hypothesis IDs, claim kinds, statuses, or formulas.

Repo root: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s6`
Skill: `skills/customer-defect-trends/`
Layout: `docs/agents/skill-layout.md` and `docs/design/customer-defect-trends/structured-layout.md`
Authority: `.scratch/customer-defect-enhancements/quantitative-contract.md` §8 and `issues/05-evidence-and-causation.md` Answer.

Do not enable fitted prediction, population causal-effect estimates, or automatic acceptance. Do not dispatch live CDA or bypass its reproduction/publication gates. Fixture checks never authorize live CDA. Do not write production campaign output. Do not commit. Do not touch `docs/handoffs/evidence/qpo-clarification/`.

Reuse Stage 5 analytics: `contrasts.mjs` `twoByTwo` / `twoFactorInteraction`; `cohorts.mjs` `selectMatureMembers` / `splitCensusForWindow`; `predictors.mjs` `filterPreReleasePredictors`; `outcomes.mjs` `buildOutcomeMetrics` (selected-only proven-introduction-share stays `eligibility: 'not-evaluable'`). Reuse Stage 3 `delivery/roles.mjs` `classifyChangeRole` and `delivery/deployment.mjs` `labelDeployment`. Reuse CDA `validateCausalProof` from `skills/customer-defect-analysis/scripts/lib/causation/proof-validation.mjs`. Reuse `sanitizeEvidenceText` for persisted dossier text.

Existing QNT-07/08/10/11 and INT-02–05 tests must keep passing. Extend them; do not weaken them.

## Versions

```js
export const INVESTIGATION_SCHEMA_VERSION = 'customer-defect-trends-investigation/v1'
export const HYPOTHESIS_REGISTRY_VERSION = 'customer-defect-trends-hypothesis-registry/v1'
export const FINDING_SCHEMA_VERSION = 'customer-defect-trends-driver-finding/v1'
export const BATCH_POLICY_VERSION = 'customer-defect-trends-investigation-batch/v1'
export const CDA_ADAPTER_VERSION = 'customer-defect-trends-cda-adapter/v1'
```

Keep `ANALYTICS_SCHEMA_VERSION` from Stage 5. Do not bump it.

## Frozen hypothesis registry

```js
export const HYPOTHESIS_IDS = Object.freeze([
  'missing-contract-validation',
  'late-change-without-revalidation',
  'insufficient-upgrade-path-validation',
  'incomplete-cross-layer-repair-validation',
])
```

| id | Pre-release factors | Outcome / contrast | Required sources |
|---|---|---|---|
| `missing-contract-validation` | `contractBoundaryChanged`, `contractValidationCovered` | mature escape share, with vs without validation | `contract-inventory`, `contract-validation-coverage`, `mature-outcomes` |
| `late-change-without-revalidation` | `artifactDiffAfterTesting`, `applicableRevalidation` | same-window escape share, with vs without revalidation | `artifact-diff`, `revalidation-matrix`, `mature-outcomes` |
| `insufficient-upgrade-path-validation` | `migrationBehaviorChanged`, `upgradePathCovered` | escapes per comparable upgrade attempts (or mature changes if exposure absent) | `upgrade-inventory`, `upgrade-execution`, `mature-outcomes` |
| `incomplete-cross-layer-repair-validation` | `priorIncompleteFix`, `crossLayerChecksBeforeRelease` | later recurrence among comparable repair changes | `repair-history`, `cross-layer-checks`, `mature-outcomes` |

These four are frozen before comparative outcome inspection. Outcome-derived extras are `exploratory: true` and cannot confirm on the same cohort.

## Statuses and claim kinds

```js
export const HYPOTHESIS_GATE_STATUSES = Object.freeze([
  'evaluable',
  'not-evaluable',
])

export const CLAIM_KINDS = Object.freeze([
  'association',
  'introduction',
  'exposing',
  'repair',
  'test-escape',
])

export const PROOF_STATUSES = Object.freeze([
  'absent',
  'reused',
  'proven',
  'contradicted',
  'inconclusive',
  'blocked',
  'failed-counterfactual',
  'unverified',
])

export const CDA_REUSE_ACTIONS = Object.freeze([
  'reuse',
  'revalidate',
  'inapplicable',
  'blocked',
])

export const BATCH_STOP_REASONS = Object.freeze([
  'proof',
  'contradicted',
  'blocked',
  'budget-exhausted',
])

export const FITTED_MODEL_STATUS = 'deferred'
export const FITTED_MODEL_REASON = 'fitted-models-disabled'
```

No finding `status`, `reason`, or `claimKind` may be `causal`, `caused`, or `driver-ranked`. Association is allowed. A large risk ratio does not upgrade `claimKind` off `association`.

## Slice ownership (do not cross)

| Slice | Owns (create/extend only these) |
|---|---|
| 1 | `investigation/schema.mjs`, `investigation/hypotheses.mjs`, `analytics/eligibility.mjs` + mirrored tests/fixtures |
| 2 | `analytics/findings.mjs`, `analytics/models.mjs` + mirrored tests; may import slice-1 modules and existing `contrasts.mjs` / `predictors.mjs` |
| 3 | `investigation/cda.mjs`, `investigation/containment.mjs`, `investigation/proof.mjs` + mirrored tests/fixtures |
| 4 | `investigation/select.mjs`, `investigation/batch.mjs` + mirrored tests/fixtures |
| 5 | `investigation/paths.mjs`, `investigation/dossier.mjs`, `investigation/write.mjs`; extend `analytics/{compute,write,paths}.mjs`, `SKILL.md`, `structured-layout.md`; E1 dossier |

## Eligibility (`analytics/eligibility.mjs`)

```js
export function selectEligibleContrastUnits({
  units, windowDays, asOf, factors, cutoffAt, proofCoverage,
} = {})
```

`units` like Stage 5 mature-selection units, plus optional `id`, `factor`, `outcome`, `availableAt`.

Rules:

- Mature membership uses `selectMatureMembers`. Immature / incomplete surveillance / unresolved attribution cannot be eligible mature negatives (`outcome` rewritten off `no-known-escape`). **QNT-07**.
- Factor measures must pass `filterPreReleasePredictors` against `cutoffAt`. Post-cutoff repair / RCA / regression-test / classifier-label cannot assign the pre-release factor. **QNT-08**. Missing trustworthy `availableAt` is excluded from the factor, not treated as factor-false.
- `proofCoverage === 'selected-only'` (default when omitted) cannot be a population driver denominator: return `status: 'not-evaluable'`, `reason: 'selected-only-denominator'`, `eligible: []`. **QNT-10**. Pass `proofCoverage: 'census'` for eligible census contrasts.
- Do not mutate `units` or `factors`.

Return:

```js
{
  status: 'eligible' | 'not-evaluable',
  reason: null | 'selected-only-denominator' | 'no-eligible-units' | 'immature-or-unresolved',
  eligible: [{ id, factor, outcome }],
  excluded: [{ id, reason: 'immature' | 'unresolved' | 'post-cutoff-predictor' | 'missing-availableAt' }],
}
```

## Hypotheses (`investigation/hypotheses.mjs`)

```js
export function hypothesisRegistry() // frozen array of the four rows, including requiredSources and exploratory: false

export function gateHypothesis({ hypothesisId, sources } = {})
// sources: { [sourceId]: { present: boolean } } or array of present source ids
// missing any required source → { status: 'not-evaluable', reason: 'missing-source', missing: [...] }
// unknown hypothesisId → { status: 'not-evaluable', reason: 'unknown-hypothesis' }

export function freezeRegistry({ cohortId, window, covariates, inspectedOutcomes } = {})
// if inspectedOutcomes === true → { frozen: false, reason: 'outcomes-already-inspected' }
// else return { frozen: true, registryVersion, cohortId, window, covariates, hypotheses: hypothesisRegistry() }
```

## Findings (`analytics/findings.mjs`)

Wrap existing `twoByTwo` / `twoFactorInteraction`. Do not change their return shapes.

```js
export function describeTwoByTwo({ rows, interval } = {})
export function describeTwoFactor({ rows, interval } = {})
```

`describeTwoByTwo` returns:

```js
{
  schemaVersion: FINDING_SCHEMA_VERSION,
  claimKind: 'association',
  table: { n11, n10, n01, n00, p1, p0, riskDifference, riskRatio, status, reason },
  nEligible: number,
  counterexamples: {
    factorPresentNoEscape: string[], // row.id where factor && !outcome
    factorAbsentEscape: string[],    // row.id where !factor && outcome
  },
  uncertainty: {
    method: 'none-exact-census' | 'wilson-score' | 'not-applicable',
    p1: { lo, hi } | null,
    p0: { lo, hi } | null,
    riskDifference: { lo, hi } | null, // percentage points when estimable
    riskRatio: { lo, hi } | null,
  },
}
```

- Default `interval` omitted/`none` → `method: 'none-exact-census'`, intervals null. Exact census counts need no sampling CI.
- `interval: 'wilson'` → Wilson score 95% intervals for `p1` and `p0` (`z = 1.96`). RD interval is `(p1.lo - p0.hi, p1.hi - p0.lo) * 100`. RR interval is null when `p0.lo === 0` or table `riskRatio` is null.
- Zero-reference or empty-group: keep the four/eight counts, `table.status === 'not-estimable'`, never `Infinity`. **QNT-11**, **INT-05**.
- JSON of the finding must not match `/caused|causal|driver-ranked/i`.
- Do not mutate `rows`.

Wilson helper may live in `findings.mjs` if the file stays < 200 lines; otherwise split `analytics/wilson.mjs`.

## Fitted models (`analytics/models.mjs`)

```js
export function fitDriverModel(_input)
// ALWAYS { status: 'deferred', reason: 'fitted-models-disabled', model: null }
```

Ignore input. No coefficients. No risk scores.

## CDA adapter (`investigation/cda.mjs`)

Import `validateCausalProof`. Do not copy the validator. Do not shell out. Do not start a CDA run.

```js
export function consumeCdaProof(ledger, { validate = validateCausalProof } = {})
// errors = validate(ledger)
// if errors mention counterfactual → proofStatus 'failed-counterfactual'
// else if errors.length > 0 → proofStatus 'unverified'
// else if introducing candidate with established+proven-regression → proofStatus 'proven', claimKind 'introduction'
// else proofStatus from ledger.causalStatus mapped onto PROOF_STATUSES ('unproven' → 'unverified')
// replay: always false

export function decideCdaReuse({
  prior, complaintScope, artifactScope, currentEvidenceDigests, proofRulesVersion,
} = {})
```

Reuse (`action: 'reuse'`, `replay: false`) only when:

- `prior.complaintScope` equals `complaintScope` (deep equality of `{ familyId, complaintId }`)
- `prior.artifactScope` equals `artifactScope` (deep equality of `{ artifactId, digest }`)
- referenced evidence digests are a subset of `currentEvidenceDigests` (verifiable)
- `prior.proofRulesVersion === proofRulesVersion`
- `prior.proofStatus` is `proven` or `reused`
- no `prior.contradiction` / `unresolvedContradiction !== true`

Otherwise:

- scope mismatch or missing prior → `inapplicable`, reason `scope-mismatch` or `no-prior`
- digest not verifiable → `revalidate`, reason `evidence-not-verifiable`
- `proofRulesVersion` changed → `revalidate`, reason `proof-rules-changed` (not replay)
- unresolved material contradiction → `revalidate`, reason `unresolved-contradiction`
- new artifact/occurrence (`artifactScope.digest !== prior.artifactScope.digest` or new `occurrenceId`) without `applicabilityEvidence === true` → `inapplicable`, reason `new-scope-needs-applicability`
- Age (`prior.createdAt`) must not by itself invalidate. A test must prove old-but-matching still reuses.

`replay` is always `false`. Fixture path cannot authorize live CDA.

## Containment (`investigation/containment.mjs`)

Read-adapter over an already-loaded Fix-tracker-like record. No filesystem/network.

```js
export function readContainment(fixRecord)
// maps terminal.war / terminal.image / hops into { build, artifact, commitSha } or null

export function interpretContainment(fixRecord)
// MUST call labelDeployment({ containment, deploymentRecord: fixRecord.deploymentRecord ?? null })
// containing war/image SUCCESS without deploymentRecord → deployed: false, recovered: false,
//   status: 'unknown', reason: 'containment-not-deployment'  (INT-02)
```

Do not treat `column: 'built'` or war/image SUCCESS as deployed or recovered.

## Proof and roles (`investigation/proof.mjs`)

```js
export function classifyDriverClaim({
  finding, ledger, linkedChanges, cdaReuse, applicabilityEvidence,
} = {})
```

Rules:

- Start from `finding.claimKind` which is always `association` until proof succeeds.
- `classifyChangeRole({ linkedChanges, cdaProof })` from delivery/roles. Repair-only without proven introduction stays `repair`. **INT-03**.
- Failed or missing counterfactual (`consumeCdaProof` → `failed-counterfactual` or `unverified`) keeps `claimKind: 'association'` even when `finding.table.riskRatio` is large (golden 6). **QNT-13**.
- Proven introducing CDA (validator errors empty, introducing candidate) may set `claimKind: 'introduction'` and `role: 'introducing'` only then.
- Proven exposing (`cdaProof.claim === 'exposing'` / candidate role `exposing-enabling` with proven proof) → `claimKind: 'exposing'`. Never collapse exposing into introducing.
- `cdaReuse.action === 'reuse'` may carry `proofStatus: 'reused'` without replay.
- New complaint/artifact scope without applicability evidence cannot inherit proven introduction.
- Return `{ claimKind, role, proofStatus, replay: false, reasons: string[] }`.
- JSON must not upgrade association to causal wording.

## Selection (`investigation/select.mjs`)

```js
export const MAX_NEW_FAMILIES = 5

export function selectInvestigationBatch({ families, policy } = {})
```

`families`: `{ familyId, impact, recurrence, contradiction, actionability, evidenceRichness, hypothesisAlignment, complaints: [{ scopeId, complaintId }] }`

- Distinct `familyId` cap is `policy.maxFamilies ?? 5`, never above 5.
- Rank by `(impact, recurrence, contradiction, actionability)` descending numeric, stable by `familyId`.
- Where eligible, include one `hypothesisAlignment === 'challenges-leading'` and one `evidenceRichness === 'poor'` even if they are not top-ranked. If including them would exceed the cap, drop the lowest-ranked convenient confirmation (`hypothesisAlignment === 'supports-leading'` and `evidenceRichness !== 'poor'`).
- Keep every materially distinct `scopeId` inside a selected family. Do not drop extra complaints.
- Return `{ familyIds, selected, rejected: [{ familyId, reason }], denominator: 'purposive-investigation' }`.
- JSON / return must not claim this is an audit sample or population prevalence.

## Batch (`investigation/batch.mjs`)

```js
export function bindRunPolicy({ selected, limits } = {})
// limits must have finite numbers > 0: source, query, attempt, timeMs
// else { dispatch: false, reason: 'numeric-limits-required', selected }
// success: { dispatch: true, selected, limits, stopReasons: BATCH_STOP_REASONS }

export function advanceCase({ investigationCase, event } = {})
// event.kind in proof | contradicted | blocked | budget-exhausted | resume
// stop kinds → status matches kind, stopped: true, nextAction preserved from event.nextAction
// resume requires event.newEvidence === true OR event.changedHypothesis === true
//   OR Number.isFinite(event.budgetExtension) && event.budgetExtension > 0
// otherwise { ...investigationCase, resumed: false, reason: 'resume-not-allowed' }
// never mutates investigationCase

export function summarizeBatch({ selected, cases, costs } = {})
// counts: selected, completed, proven, contradicted, inconclusive, blocked
// each count has { value, denominator: named string }
// nextBatch: 'review-required'
// chain: false
// estimatePopulationRisk is not-evaluable reason 'purposive-cda-not-population-sample' (QNT-10)

export function estimatePopulationRisk(_batch)
// always { status: 'not-evaluable', reason: 'purposive-cda-not-population-sample', value: null }
```

Completed = cases whose status is one of proven, contradicted, inconclusive, blocked, budget-exhausted. Inconclusive includes `status === 'inconclusive'`.

## Dossier and snapshot (slice 5)

```
snapshots/<id>/
  analytics/contrasts.json
  investigation/hypotheses.json
  investigation/findings.json
  investigation/batch.json
  investigation/dossiers/<familyId>.json
```

`buildDriverDossier({ finding, claim, batch, hypothesis, evidence, names })` sanitizes text via `sanitizeEvidenceText` (**INT-04**). Includes eligible counts, effect sizes, uncertainty, counterexamples, proof status, change role, reused-vs-new, costs, unresolved next action.

`computeAnalytics` gains optional `hypotheses`, `contrastRows`, `investigation` inputs and returns `findings`, `investigation` without changing existing metric arithmetic.

## Tests

Acceptance IDs **must appear in test titles** for Stage 6 A1: QNT-07, QNT-08, QNT-10, QNT-11, QNT-13, INT-02, INT-03, INT-04, INT-05.

Golden association: reuse `goldenTwoByTwoRows()` → RR=6, RD=25pp, claimKind association.

QNT-13 golden: same table plus a CDA ledger that is proven-regression/established except `counterfactualEvidence` omitted → `failed-counterfactual`, claimKind still `association`, role not introducing when linked changes are repair-only.

Freeze fixture objects. Assert inputs unchanged after each call.

TDD: failing test first. Modules < 200 lines. Functions < 50. Pure compute except `investigation/write.mjs`. `const` by default. No axios. No classes with mutable state.

## Out of this stage

- Live CDA dispatch / headed reproduction
- Prevention (Stage 7)
- Manager UI charts for drivers (Stage 8)
- Production refresh / live Jira
- Automatic acceptance
- Fitted models / causal savings / population causal effects
- Customer-first discovery formula
