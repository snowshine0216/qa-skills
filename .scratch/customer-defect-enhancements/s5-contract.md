# Stage 5 analytics contract

Shared API for quantitative cohorts, ratios, coverage partitions, validation-gap matrix, and withheld rates. Implementers must not invent competing metric IDs, statuses, or formulas.

Repo root: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s5`
Skill: `skills/customer-defect-trends/`
Layout: `docs/agents/skill-layout.md` and `docs/design/customer-defect-trends/structured-layout.md`
Authority: `.scratch/customer-defect-enhancements/quantitative-contract.md` §§2–7 and issues `04-cohorts-and-metrics.md` / `05-evidence-and-causation.md` answers.

Do not enable customer-first discovery reporting. Do not emit fitted prediction or population causal estimates. Do not enable automatic acceptance. Do not write production campaign output. Do not commit. Do not touch `docs/handoffs/evidence/qpo-clarification/`.

Reuse existing Stage 3 delivery helpers: `delivery/digest.mjs` `digestOf` / `bindLink` / `invalidateAbsence`; `delivery/census.mjs` `buildReleasedChangeCensus`; `delivery/coverage.mjs` `classifyCoverage`; `delivery/artifact.mjs` `resolveArtifactApplicability` / `resolveRevalidation`; `delivery/churn.mjs` `measureDeliveredChurn`; `delivery/schema.mjs` constants. Do not duplicate sha256.

Existing QNT-01 / QNT-05 / QNT-06 / QNT-09 / QNT-12 delivery tests must keep passing. Extend them; do not weaken them.

## Versions

```js
export const ANALYTICS_SCHEMA_VERSION = 'customer-defect-trends-analytics/v1'
export const METRIC_DEFINITION_VERSION = 'customer-defect-trends-metric/v1'
export const CALCULATION_VERSION = 'customer-defect-trends-calculation/v1'
export const FAMILY_SCHEMA_VERSION = 'customer-defect-trends-defect-family/v1'
export const MATRIX_SCHEMA_VERSION = 'customer-defect-trends-validation-matrix/v1'
```

## Metric IDs (frozen)

```js
export const METRIC_IDS = Object.freeze([
  'released-change-volume',
  'delivered-code-churn',
  'development-activity-churn',
  'relative-delivered-churn',
  'change-spread',
  'late-change-share',
  'repeated-modification-share',
  'behavioral-plan-coverage',
  'applicable-execution-coverage',
  'applicable-pass-coverage',
  'changed-code-coverage',
  'change-revalidation-completeness',
  'confirmed-test-detection-yield',
  'test-infrastructure-failure-share',
  'test-customer-defect-ratio',
  'observed-escape-share',
  'customer-first-discovery-share',
  'known-before-release-escape-share',
  'changes-with-observed-escapes',
  'customer-defect-burden-per-100-changes',
  'exposure-normalized-incident-rate',
  'time-to-first-observed-customer-escape',
  'proven-introduction-share',
  'direct-rework',
])
```

`customer-first-discovery-share` is always `status: 'deferred'`, `reason: 'customer-first-discovery-deferred'`, `value: null`. Never emit `E/(T+E)` or drop post-release internal-first families from any enabled denominator.

## Statuses

```js
export const METRIC_STATUSES = Object.freeze([
  'computed',
  'withheld',
  'not-estimable',
  'deferred',
  'uncertified',
])
```

- `computed` — valid numerator and denominator; `value` is a finite number (including observed 0).
- `withheld` — no valid denominator, missing usage telemetry, or unsupported rate; `value` is `null` plus `reason`. Never invent 0.
- `not-estimable` — sparse/zero-reference contrast that would produce an infinite risk ratio; keep counts.
- `deferred` — explicitly out of initial scope (customer-first).
- `uncertified` — defect-only input cannot certify a released-change denominator (QNT-01).

Unknown is a separate missingness state from observed zero. No denominator → `null` with reason; never 0 or an invented estimate.

## Metric record (`scripts/lib/analytics/metric.mjs`)

`buildMetricRecord(fields)` returns a new object. Do not mutate `fields`. Required keys:

```js
{
  schemaVersion: ANALYTICS_SCHEMA_VERSION,
  metricId,                 // from METRIC_IDS
  definitionVersion: METRIC_DEFINITION_VERSION,
  calculationVersion: CALCULATION_VERSION,
  snapshotId,
  populationPolicy,         // e.g. 'released-change-census' | 'confirmed-defect-families'
  cohortId,
  unit,                     // 'family' | 'change' | 'requirement-cell' | 'line' | 'attempt' | 'ratio' | 'share' | 'per-100-changes' | 'exposure-rate'
  numerator: { ids, count } | { membershipDigest, count, path },
  denominator: { ids, count } | { membershipDigest, count, path } | { quantity, unit } | null,
  exclusions: [{ id, reason }],
  missingness: { ids, count, reason },
  attributionPolicy,        // 'global-unique' | 'overlapping-surface' | 'linked-to-N'
  timeAnchor,               // 'artifact-delivery' | 'deployment' | 'activation' | 'report-build' | 'defect-release'
  window: { days, asOf, mature } | null,
  sourceDigests: { ... },   // sha256 hex via digestOf
  uncertaintyMethod: 'none-exact-census' | 'not-applicable',
  eligibility: 'eligible' | 'immature' | 'unresolved' | 'excluded' | 'not-evaluable',
  status,                   // METRIC_STATUSES
  value,                    // number | null
  reason,                   // string | null
}
```

Large memberships may replace inline `ids` with `{ membershipDigest, count, path }` where `path` is snapshot-relative `analytics/memberships/<metricId>.json` and `membershipDigest = digestOf(sorted ids)`.

`withholdMetric({ metricId, reason, ...context })` builds the same record with `status: 'withheld'`, `value: null`.

If `denominator` is null/empty and the metric is a rate, status is `withheld` (`reason: 'no-denominator'` or a more specific reason). Do not divide.

## Defect families (`scripts/lib/analytics/families.mjs`)

Input findings (do not mutate):

```js
{
  id,                       // source issue/finding key
  channel: 'test' | 'customer',
  confirmed: true | false,
  aliases: string[],        // other keys claimed identical
  aliasEvidence: 'supported' | 'unresolved',
  firstDetectedAt,          // ISO or null
  beforeRelease: true | false | null,
  linkedChangeIds: string[],
  attribution: 'resolved' | 'unmatched' | 'unresolved',
  surfaces: string[],
}
```

`joinDefectFamilies(findings)`:

- Evidence-backed (`aliasEvidence === 'supported'`) aliases merge into one canonical family.
- Unresolved aliases stay as separate families with `confirmation: 'unresolved'`; they are excluded from T/C/O numerators and listed in missingness.
- Canonical `familyId` is the lexicographically smallest confirmed key in the merged alias set (or the sole id).
- Retain per-channel earliest `firstDetectedAt` and the raw issue/finding keys.
- A qa-browser-test Product defect is a finding, not automatically a Customer Defect. Test-channel families stay in the test-detected population until a supported identity mapping joins them.

Output family:

```js
{
  familyId,
  aliases: string[],        // sorted unique
  confirmation: 'confirmed' | 'unresolved',
  channels: {
    test: { keys, firstDetectedAt, beforeRelease } | null,
    customer: { keys, firstDetectedAt } | null,
  },
  linkedChangeIds: string[],
  surfaces: string[],
}
```

`partitionFamilies(families, { cutoffAt })` returns `{ T, C, O, unresolved, testOnly, customerOnly }` as arrays of `familyId`. T = confirmed families with test detection before the release cutoff. C = confirmed customer-observed families in the declared cohort/window. O = intersection. Counts happen after set construction.

## Ratios (`scripts/lib/analytics/ratios.mjs`)

Golden arithmetic (must appear in tests): T=20, C=5, O=2 → union=23, `T/C = 4`, observed escape share `5/23`, known-before-release `O/C = 2/5`. Display ratio as counts plus value; do not round away 5/23.

```
test-customer-defect-ratio        value = T/C when C>0 else withheld reason 'zero-customer-denominator'
observed-escape-share             value = C / (T + C - O) when (T+C-O)>0 else withheld reason 'empty-union'
known-before-release-escape-share value = O/C when C>0 else withheld reason 'zero-customer-denominator'
customer-first-discovery-share    always deferred
```

QNT-02: duplicate internal/customer aliases produce distinct union, T/C, and observed escape share; retain channel history; withhold deferred customer-first, including post-release internal-first cases.

QNT-03: no customer defects, no changes, unknown exposures, and missing observation are separate states. No division-by-zero. Observed zero (T=0,C=0 is empty union withheld; T>0,C=0 ratio withheld with counts T,C,O retained). Missing observation is not a negative outcome.

`summarizeOverlap({ T, C, O })` returns `{ tCount, cCount, oCount, unionCount, ratio, escapeShare, knownBeforeReleaseShare }` with nulls when withheld.

## Cohorts (`scripts/lib/analytics/cohorts.mjs`)

Keep four clocks distinct: report-build, defect-release assignment, artifact-delivery, proven introduction. Initial analytics view uses `timeAnchor: 'artifact-delivery'`.

Windows: 30, 60, 90 days from the named delivery/deployment/activation event. `selectMatureMembers({ units, windowDays, asOf, observedThrough })` includes only units observed through the full window. Younger units go to `immature` and cannot receive `no-known-escape`. Incomplete surveillance or missing observation → `unresolved`, never a mature negative.

QNT-07: immature cohort or incomplete surveillance cannot be an eligible mature negative outcome.

`N` is the mature outcome-eligible subset of `N_all`. Publish `N_all`, `N`, exclusions by reason, immature, and unresolved separately.

`released-change-volume` reports distinct `F_all`, `N_all`, and changes without a resolved feature link. If census `status === 'uncertified'`, the metric is `uncertified` / `defect-only-input` (QNT-01). Omitted `defects` is not a measured zero-escape rate.

## Surfaces (`scripts/lib/analytics/surfaces.mjs`)

Overlapping sets (QNT-04):

- Global unique family/change counts use `attributionPolicy: 'global-unique'`.
- Per-surface counts count a family once per touched surface and a change once per touched surface (`overlapping-surface`).
- Do not sum surface rows to claim a global total.
- Do not divide an overlapping numerator by an exclusive denominator.
- Unmapped/ambiguous attribution is a separate missingness bucket.
- No primary-surface forcing, no fractional allocation.

`reconcileSurfaceMemberships({ families, changes })` returns `{ global, bySurface, unmapped }` where `global.familyCount` equals unique family ids and `sum(bySurface.*.familyCount)` may exceed it.

## Outcomes (`scripts/lib/analytics/outcomes.mjs`)

```
changes-with-observed-escapes           distinct eligible changes with supported customer-escape attribution / N
customer-defect-burden-per-100-changes  100 * C_N / N   (C_N = customer families with supported links into exact N)
exposure-normalized-incident-rate       withheld unless matching exposure quantity exists (reason 'unknown-exposure'); retain per-change measures
time-to-first-observed-customer-escape  elapsed from named activation/deployment/delivery clock to first matching customer detection; creation-only is labelled report-based
proven-introduction-share               CDA-proven introduction / customer families in scope; selected cases are not a population rate if the investigation set is purposive — Stage 5 still emits the descriptive share with eligibility 'not-evaluable' when proof coverage is selected-only
direct-rework                           count of linked corrective changes, reopenings, incomplete fixes, emergency backports; no hours conversion
```

INT-05: when a driver denominator or exposure is unavailable, block unsupported rate/causal claims (`status: 'withheld'`, no causal wording) and retain descriptive counts.

Uncertain attribution cannot silently produce negative training labels. Unmatched defects that could belong to a candidate change leave that change `unresolved`.

## Coverage partitions (`scripts/lib/analytics/coverage.mjs`)

Wrap `classifyCoverage`. For each layer partition the declared inventory into A supported covered, G demonstrated gaps, U unresolved, Q=A+G+U.

Report:

- confirmed coverage `A/Q`
- evidence-resolved share `(A+G)/Q`
- conditional known-only `A/(A+G)` (null if A+G=0)
- missingness bounds `[A/Q, (A+U)/Q]` — these are not statistical confidence

Golden: 10 cells, 6 covered, 1 gap, 3 unknown → 60% confirmed, 30% unknown; do not claim 90%.

Applicable execution: completed = passed or failed; skipped/blocked/waived/cancelled do not count. Unknown result identity stays unknown.

Applicable pass: passing applicable check and no unresolved later contradictory relevant failure at the declared cutoff. Historical predictors exclude post-cutoff evidence.

Without a requirement inventory, emit plan-execution completeness, not overall behavioral coverage (already QNT-05). Partial instrumentation is not total changed-code coverage.

Changed-code coverage denominator is instrumented eligible changed lines; also report instrumented/all eligible changed lines.

## Validation matrix (`scripts/lib/analytics/matrix.mjs`)

Unit: relevant delivered change × applicable requirement cell × target component/artifact/configuration.

```js
export const MATRIX_OUTCOMES = Object.freeze([
  'scenario_gap',
  'coverage_absent',
  'execution_gap',
  'unvalidated_change',
  'artifact_gap',
  'environment_gap',
  'data_gap',
  'upgrade_gap',
  'applicable_equivalent',
  'signal_handling_gap',
  'assertion_effectiveness_unknown',
  'applicable',
  'unknown',
])
```

`classifyMatrixCell(input)` maps quantitative-contract §7 patterns. Reuse `resolveRevalidation` / `resolveArtifactApplicability`. A matching plan hash, broad build label, or similar patch is not applicability. Exact identity or documented relevant-component/content equivalence (including dependencies and configuration/data/upgrade) may yield `applicable_equivalent` with the equivalence evidence digest retained.

Absence (`coverage_absent`, `scenario_gap`, `execution_gap`) requires an adequately complete applicable historical inventory; truncated/expired/exhausted search stays `unknown`.

`buildValidationMatrix({ cells, snapshotId, sourceDigests })` publishes gap counts and shares using eligible cells, plus unknown-cell counts, plus change-level shares so multi-scenario features cannot dominate.

QNT-06: relevant post-test component diff → `unvalidated_change` (or `unknown` if execution inventory incomplete); equivalent backport → `applicable_equivalent`; absent identity → `unknown`.

QNT-12: every cell and metric link carries `snapshotId`, `sourceDigest`, `contentDigest` via `bindLink`. Newly indexed old evidence invalidates dependent absence findings via `invalidateAbsence`.

## Delivery identity / diffs (`scripts/lib/delivery/`)

- `identityMap.mjs` — map test findings ↔ customer families via supported alias evidence; uncertain pairs stay unresolved. Map tested artifact ↔ delivered artifact via digest or documented equivalence.
- `diff.mjs` — predecessor vs delivered identity; late changes are those added after the applicable validation cutoff using artifact ancestry/content, not timestamps alone.
- Extend `churn.mjs` (keep under 200 lines; split if needed):
  - `measureDevelopmentChurn({ changes, policy })` — sum additions/deletions across canonical nonduplicated development changes; exclude merges; never sum with delivered churn.
  - `measureChangeSpread({ files, components, contracts })` — distinct touched files, components, documented component-boundary contracts.
  - `measureRepeatedModification({ files, canonicalChangeIdsByFile, threshold })` — files touched by ≥2 canonical changes / eligible changed files.
  - `measureLateChangeShare({ changes, validationCutoff, ancestry })` — eligible changes after cutoff / eligible delivered changes.

Zero baseline relative churn remains null/`new-component` (existing QNT-09).

## Predictors (`scripts/lib/analytics/predictors.mjs`)

`filterPreReleasePredictors({ measures, cutoffAt })` keeps measures whose trustworthy `availableAt` is ≤ cutoff. Drop later repair PRs, later RCA labels, later regression tests, later classifier labels from historical predictors. Outcome labels may arrive later: record `labelAvailableAt` separately and never back-date them into predictors.

QNT-08 must fail if a post-cutoff RCA or regression test becomes a pre-release coverage/predictor input.

## Contrasts (`scripts/lib/analytics/contrasts.mjs`) — Stage 5 descriptive only

`twoByTwo({ factor, outcome })` returns all four cell counts `{ n11, n10, n01, n00 }` (factor×outcome; 1 = present/event). Also `p1`, `p0`, `riskDifference` (percentage points), `riskRatio` or `status: 'not-estimable'` when the reference event rate is 0. Never emit `Infinity`.

`twoFactorInteraction({ factorA, factorB, outcome })` retains four joint-factor groups 00/01/10/11 each with event and non-event counts (eight counts). Prespecified additive contrast `(p11-p10)-(p01-p00)`. Comparing the conjunction against everyone else is not an interaction contrast.

No causal wording in `status`, `reason`, or labels (`association` is allowed; `caused`, `causal`, `driver-ranked` are not). Sparse/zero-event cells stay descriptive/not-estimable (QNT-11). Driver rankings are not emitted.

INT-05 applies: missing denominator/exposure → withhold the rate, keep the four/eight counts.

## Snapshot artifacts

Written under `snapshots/<id>/`:

```
delivery/census.json
analytics/metrics.json          # array of metric records (inline ids omitted when referenced)
analytics/families.json
analytics/matrix.json
analytics/memberships/<metricId>.json
```

Helpers in `refresh/store.mjs` (or `analytics/paths.mjs` if store would exceed 200 lines): `deliveryCensusPath`, `analyticsMetricsPath`, `analyticsFamiliesPath`, `analyticsMatrixPath`, `analyticsMembershipPath`.

`writeAnalyticsSnapshot(staging, analytics)` is I/O. Pure compute lives in `analytics/compute.mjs`:

`computeAnalytics({ census, findings, coverage, matrixCells, exposure, snapshotId, asOf, windowDays, cutoffAt, sourceDigests })` → `{ metrics, families, matrix, memberships }`.

Default fixture refresh may compute from injected census/findings; when omitted, write empty certified-unknown analytics with explicit `reason: 'analytics-input-absent'` rather than inventing zeros. Do not treat omitted defects as a measured zero-escape rate.

## Projection / export / HTTP (A2)

- Manager projection gains `analytics: { snapshotId, metrics: summaries }` where summaries are `{ metricId, status, value, reason, numeratorCount, denominatorCount, window, eligibility }` — no customer names, no membership PII.
- Export `test-planning` gains the same summaries plus overlap counts. `assertExportClean` remains in force (no names, INC, SN, customfield_10355, hasServiceNowCase).
- HTTP:
  - `GET /api/metrics` → pinned `{ snapshotId, reviewRevision, metrics }`
  - `GET /api/metrics/:metricId` → pinned metric record + membership ids (change/family ids only)
  - `GET /api/metrics/:metricId/cell?cellId=` → pinned matrix cell
- Pin every payload with existing `withPin`. Membership drilldown must match the metric's numerator/denominator counts and digests.
- Conflicted overlay values stay excluded from verified ranking/RCA bars (existing rule). Analytics uses declared census/family membership, not overlay charts.

## Tests

Mirror `scripts/lib/analytics/*.mjs` → `scripts/test/analytics/*.test.mjs`. Fixtures in `scripts/test/analytics/fixtures/`.

Acceptance IDs **must appear in test titles**: QNT-01–09, QNT-11, QNT-12, INT-05. QNT-10 is Stage 4/6. Customer-first must be asserted as withheld/deferred, not computed.

Golden fixtures freeze input objects. Assert inputs are unchanged after the call.

TDD: write the failing test first. Modules < 200 lines. Functions < 50. Pure compute; I/O only in write/HTTP/export. `const` by default. No axios. No classes with mutable state.

## Out of this stage

- Manager UI charts/drawers for metrics (Stage 8)
- CDA investigation dossiers, five-family cap, hypothesis registry (Stage 6)
- Prevention (Stage 7)
- Production refresh / live Jira
- Automatic acceptance
- Customer-first discovery formula
- Fitted models / causal savings
