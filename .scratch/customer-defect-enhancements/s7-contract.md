# Stage 7 prevention contract

Shared API for preventive-action lineage, action-specific verification, one active trial, adoption, and exposure-aware outcome reporting. Implementers must not invent competing action types, states, verification kinds, effectiveness labels, or formulas.

Repo root: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s7`
Skill: `skills/customer-defect-trends/`
Layout: `docs/agents/skill-layout.md` and `docs/design/customer-defect-trends/structured-layout.md`
Authority: `.scratch/customer-defect-enhancements/quantitative-contract.md` §9 and `issues/07-prevention-and-manager-decisions.md` Answer.

Do not auto-publish organizational knowledge. Do not import `skills/qa-plan-gap-miner/**`, `skills/customer-defect-triage/**`, or `tools/knowledge-dashboard/**`. Do not bypass CDA proof, independent automatic-field qualification, or authority over outside systems. Project approval cannot change another team's production system. Do not enable automatic acceptance. Do not write production campaign output. Do not commit. Do not touch `docs/handoffs/evidence/qpo-clarification/` or untracked `.scratch/customer-defect-enhancements/s3-*` / `s4-*` / `s5-*` files. Do not bump VERSION/CHANGELOG.

Reuse `digestOf` from `delivery/digest.mjs`. Reuse `buildMetricRecord` / `withholdMetric` from `analytics/metric.mjs`. Reuse `selectMatureMembers` from `analytics/cohorts.mjs`. Reuse `filterPreReleasePredictors` from `analytics/predictors.mjs`. Reuse `twoByTwo` / `describeTwoByTwo` from analytics. Reuse `sanitizeEvidenceText` for persisted dossier text. Reuse `writeJsonAtomic` from `lib/json-io.mjs`.

Existing export, analytics, investigation, and review tests must keep passing. Extend them; do not weaken them.

Evidence repair is a separate action type, not a preventive-control trial. Implementation completion does not prove prevention. Self-review is not independent audit.

## Versions

```js
export const PREVENTION_SCHEMA_VERSION = 'customer-defect-trends-prevention/v1'
export const ACTION_SCHEMA_VERSION = 'customer-defect-trends-prevention-action/v1'
export const TRIAL_SCHEMA_VERSION = 'customer-defect-trends-prevention-trial/v1'
export const EVALUATION_SCHEMA_VERSION = 'customer-defect-trends-prevention-evaluation/v1'
export const GAP_MINER_ADAPTER_VERSION = 'customer-defect-trends-gap-miner-adapter/v1'
```

Keep `ANALYTICS_SCHEMA_VERSION` from Stage 5. Do not bump it. Do not add prevention metric ids to `analytics/schema.mjs` `METRIC_IDS`.

## Frozen vocabularies

```js
export const SOLE_APPROVER_ROLE = 'pilot-owner'

export const ACTION_TYPES = Object.freeze([
  'detection',
  'execution-selection',
  'signal-handling',
  'evidence-repair',
])

export const PREVENTIVE_ACTION_TYPES = Object.freeze([
  'detection',
  'execution-selection',
  'signal-handling',
])

export const ACTION_STATES = Object.freeze([
  'proposed',
  'approved',
  'rejected',
  'blocked',
  'implemented',
  'withdrawn',
  'retired',
  'revised',
])

export const VERIFICATION_KINDS = Object.freeze([
  'detection-replay',
  'process-rehearsal',
  'evidence-repair',
])

export const VERIFICATION_STATUSES = Object.freeze([
  'unverified',
  'verified',
  'blocked',
  'inconclusive',
])

export const TRIAL_STATUSES = Object.freeze([
  'backlog',
  'active',
  'completed',
  'expanded',
  'revised',
  'retired',
])

export const EFFECTIVENESS_LABELS = Object.freeze([
  'inconclusive',
  'observed-association',
  'not-evaluable',
])

export const WITHDRAWAL_REASONS = Object.freeze([
  'contradictory-replay',
  'material-applicability-change',
  'missed-execution',
  'burdensome-false-alarms',
])

export const PREVENTION_METRIC_IDS = Object.freeze([
  'approval-completion-throughput',
  'mechanism-detection-verification',
  'process-control-verification',
  'evidence-repair-verification',
  'control-adoption',
  'applicable-preventive-execution',
  'recurrence',
  'observed-outcome-comparison',
])
```

No `effectiveness`, `status`, `reason`, or metric wording may be `effective`, `prevented`, `100%-prevented`, `causal-savings`, or `caused`. Association is allowed. Zero recurrence is not prevention.

`SOLE_APPROVER_ROLE` is a role token, not a person's name. Tests use `approverId: 'pilot-owner'`. Do not invent a production identity.

## Slice ownership (do not cross)

| Slice | Owns (create/extend only these) |
|---|---|
| 1 | `prevention/schema.mjs`, `prevention/gapMiner.mjs`, `prevention/approval.mjs` + mirrored tests/fixtures |
| 2 | `prevention/verify.mjs` + mirrored tests/fixtures; may import slice-1 modules. If `verify.mjs` would exceed 200 lines, split `prevention/detection.mjs`, `prevention/process.mjs`, `prevention/repair.mjs` and keep a thin dispatcher in `verify.mjs` |
| 3 | `prevention/trial.mjs`, `prevention/revise.mjs`, `prevention/withdraw.mjs` + mirrored tests; may import slice-1 modules |
| 4 | `prevention/adoption.mjs`, `prevention/evaluate.mjs` + mirrored tests/fixtures; may import slice-1 modules and existing analytics helpers |
| 5 | `prevention/paths.mjs`, `prevention/dossier.mjs`, `prevention/write.mjs`, `prevention/assemble.mjs`, `prevention/metrics.mjs`; extend `analytics/{compute,write}.mjs`, `export/testPlanning.mjs`, `SKILL.md`, `structured-layout.md`; isolation ratchet; E1 dossier |

## Proposal shape

A Trends proposal is a plain object. Do not mutate it.

```js
{
  proposalId: string,
  version: string,
  digest: string,            // digestOf(canonical body) or Gap-miner proposal_digest
  evidenceDigest: string,
  actionType: ACTION_TYPES value,
  supportedGap: { id, kind } | null,
  hypothesis: { id, explicit: true } | { id, proven: true } | null,
  scope: { artifacts?: string[], surfaces?: string[], upgrades?: string[] },
  intendedCheck: { checkId, kind } | null,
  owner: SOLE_APPROVER_ROLE,
}
```

Canonical body for a new Trends digest is:

```js
{
  proposalId, version, evidenceDigest, actionType,
  supportedGap, hypothesis, scope, intendedCheck, owner,
}
```

Gap-miner handoff keeps the incoming `proposal_digest` as `digest` (do not re-hash Gap-miner's algorithm).

A proposal may be approved only when `supportedGap` is present **or** `hypothesis.explicit === true`. Unproven mechanisms may be an explicitly hypothetical trial. Missing both → cannot approve.

## Gap-miner read adapter (`prevention/gapMiner.mjs`)

Read-adapter over an already-loaded record. No filesystem, network, or Gap-miner imports. Never write knowledge.

```js
export function readApprovedProposal(record)
```

`record` shape (already loaded):

```js
{
  proposal_id,
  proposal_digest,
  semantic_digest,
  owner,                    // must be 'qa-plan-gap-miner'
  article: { type, pattern_id, ... },
  approval: {
    event_id, decision, reviewer, proposal_id, proposal_digest,
  },
  status,                   // 'reviewed' | 'published' | 'draft' | ...
  actionType,               // optional Trends overlay
  supportedGap,             // optional
  hypothesis,               // optional
  scope,                    // optional
  intendedCheck,            // optional
  evidenceDigest,           // optional
}
```

Rules:

- `owner !== 'qa-plan-gap-miner'` → `{ accepted: false, reason: 'gap-miner-owner-required', publishKnowledge: false }`
- `article.type` present and not `'cross_functional'` → `{ accepted: false, reason: 'cross-functional-article-required', publishKnowledge: false }`
- `status` is `'draft'` or missing approval / `approval.decision !== 'approve'` → `{ accepted: false, reason: 'not-approved', publishKnowledge: false }`
- `approval.proposal_digest !== record.proposal_digest` or `approval.proposal_id !== record.proposal_id` → `{ accepted: false, reason: 'proposal-binding-mismatch', publishKnowledge: false }`
- Success:

```js
{
  accepted: true,
  publishKnowledge: false,
  source: 'gap-miner',
  proposal: {
    proposalId: record.proposal_id,
    version: record.semantic_digest ?? record.proposal_digest,
    digest: record.proposal_digest,
    evidenceDigest: record.evidenceDigest ?? record.proposal_digest,
    actionType: record.actionType ?? null,
    supportedGap: record.supportedGap ?? null,
    hypothesis: record.hypothesis ?? null,
    scope: record.scope ?? {},
    intendedCheck: record.intendedCheck ?? null,
    owner: SOLE_APPROVER_ROLE,
    gapMiner: {
      owner: 'qa-plan-gap-miner',
      approvalEventId: record.approval.event_id,
      reviewer: record.approval.reviewer,
      status: record.status,
    },
  },
}
```

`publishKnowledge` is always `false`. A test must prove a reviewed proposal does not imply knowledge publication.

## Approval (`prevention/approval.mjs`)

```js
export function approveAction({ proposal, approval } = {})
export function independentAuditStatus(approvalOrResult)
export function canQualifyAutomaticField({ approval, independentReview } = {})
export function executionAuthority({ action, access } = {})
```

`approval` input:

```js
{
  approverId,               // must be SOLE_APPROVER_ROLE ('pilot-owner')
  proposalId,
  proposalVersion,
  proposalDigest,
  reviewedEvidenceDigest,
  kind,                     // 'self-review' for this pilot
  createdAt,
}
```

`approveAction` rules:

- Missing `proposal.supportedGap` and `proposal.hypothesis?.explicit !== true` → `{ approved: false, reason: 'gap-or-hypothesis-required' }`
- `approval.approverId !== SOLE_APPROVER_ROLE` or `proposal.owner` is set and not `SOLE_APPROVER_ROLE` → `{ approved: false, reason: 'sole-approver-required' }`
- `approval.proposalId !== proposal.proposalId` or `approval.proposalVersion !== proposal.version` or `approval.proposalDigest !== proposal.digest` or `approval.reviewedEvidenceDigest !== proposal.evidenceDigest` → `{ approved: false, reason: 'proposal-binding-mismatch' }`
- Success (never mutates `proposal`):

```js
{
  approved: true,
  action: {
    schemaVersion: ACTION_SCHEMA_VERSION,
    actionId: proposal.proposalId,
    ...proposal fields,
    state: 'approved',
    approval: {
      ...approval,
      kind: 'self-review',
      digest: digestOf({
        approverId: approval.approverId,
        proposalId: approval.proposalId,
        proposalVersion: approval.proposalVersion,
        proposalDigest: approval.proposalDigest,
        reviewedEvidenceDigest: approval.reviewedEvidenceDigest,
        kind: 'self-review',
        createdAt: approval.createdAt,
      }),
    },
    reviewKind: 'self-review',
    independentAudit: {
      satisfied: false,
      reason: 'self-review-not-independent-audit',
    },
    history: [/* the approval event */],
  },
}
```

Even if `approval.kind === 'independent'`, this path is prevention self-review: still `reviewKind: 'self-review'` and independent audit not satisfied. A committee/multi-team sign-off is not required and not accepted as a substitute for the sole approver.

`independentAuditStatus`:

- Always `{ satisfied: false, reason: 'self-review-not-independent-audit' }` when the input is a prevention approval / `approveAction` result.
- Do not call `review/qualification.mjs`.

`canQualifyAutomaticField`:

- If only prevention approval is present, or `independentReview` is missing / `kind !== 'independent'` / `distinctFromApprover !== true`: `{ qualified: false, reason: 'self-review-not-independent-audit' }`
- A supplied independent review still does **not** qualify automatic fields from this module: `{ qualified: false, reason: 'prevention-approval-not-automatic-qualification' }`
- Stage 4 review/authorization remains the only qualification path.

`executionAuthority`:

- `access?.available === true` → `{ allowed: true, status: 'executable', reason: null }`
- otherwise `{ allowed: false, status: 'recommended', reason: 'authority-unavailable' }`
- Unavailable authority does not reject the approval and does not occupy or block other trials.

## Verification (`prevention/verify.mjs`) **QNT-14**

Dimensions stay distinct: implemented, applied/executed, mechanism-detection verified, customer outcomes. Completing work is not verification.

```js
export function verifyDetection({ action, replay, implemented } = {})
export function verifyProcessControl({ action, rehearsal, adoption } = {})
export function verifyEvidenceRepair({ action, restoration } = {})
export function verifyAction(input = {})
```

`verifyAction` routes on `action.actionType`: detection → `verifyDetection`; `execution-selection` / `signal-handling` → `verifyProcessControl`; `evidence-repair` → `verifyEvidenceRepair`; unknown → `{ status: 'blocked', reason: 'unknown-action-type' }`.

Shared blocked reasons:

- action not `state === 'approved'` (and not a later state that still carries a valid approval) → `approval-required`
- `replay` / `rehearsal` / `restoration` omitted while `implemented === true` → `completion-is-not-verification`
- `source === 'model-assertion'` → `model-assertion-not-proof`

Do not mutate inputs.

### Detection replay

`replay`:

```js
{
  source: 'recorded-check' | 'model-assertion',
  faulty: { artifactId, digest, checkId, conditions, result },
  corrected: { artifactId, digest, checkId, conditions, result },
}
```

`result` fail tokens: `fail`, `failed`, `detected`. Pass tokens: `pass`, `passed`.

Verified only when:

- `action.actionType === 'detection'`
- approved
- `source === 'recorded-check'`
- faulty and corrected each have `artifactId`, `digest`, `checkId`, `result`
- same `checkId`
- counterparts differ: `faulty.digest !== corrected.digest` (artifactId may match when content changed)
- faulty result is a fail token and corrected result is a pass token

Otherwise:

- missing identities/results → `{ status: 'blocked', kind: 'detection-replay', reason: 'replay-prerequisites-missing' }`
- same digest counterparts → `{ status: 'blocked', kind: 'detection-replay', reason: 'replay-prerequisites-missing' }`
- both pass, both fail, or inverted → `{ status: 'inconclusive', kind: 'detection-replay', reason: 'replay-did-not-discriminate' }`

Success:

```js
{
  status: 'verified',
  kind: 'detection-replay',
  reason: null,
  preventsDefects: null,          // detection verified ≠ customer prevention
  identities: { faulty, corrected, checkId },
}
```

### Process rehearsal

`rehearsal`:

```js
{
  source: 'recorded-check' | 'model-assertion',
  kind: 'execution-selection' | 'signal-handling',
  previouslyMissedCheckSelected: boolean,
  adverseSignalReachedDecision: boolean,
  identities: { checkId, decisionId, conditions },
}
```

Verified only when approved, `source === 'recorded-check'`, identities `checkId` present, rehearsal.kind matches action type, and:

- execution-selection: `previouslyMissedCheckSelected === true`
- signal-handling: `adverseSignalReachedDecision === true`

Missing identities → `rehearsal-prerequisites-missing` (blocked). False flags → `rehearsal-did-not-demonstrate` (inconclusive).

Success includes `adoptionSeparate: true`. The `adoption` argument is ignored for verification status; a test must pass verification with `adoption: null` and fail if verification is derived from later adoption.

### Evidence repair

`restoration`: `{ identityRestored: boolean, completenessRestored: boolean, scope }`

Verified when both restored flags are `true` and `scope` is present. Missing restoration → `repair-prerequisites-missing` (blocked). Partial restore → `inconclusive`, `repair-incomplete`.

Success:

```js
{
  status: 'verified',
  kind: 'evidence-repair',
  reason: null,
  preventsDefects: false,
}
```

Evidence-repair verification must never set a prevention-effectiveness label and must never use kind `detection-replay` or `process-rehearsal`.

## Trial lifecycle (`prevention/trial.mjs`, `revise.mjs`, `withdraw.mjs`) **QNT-15**

```js
export function listQueue({ actions } = {})
export function startTrial({ actions, candidate, budget } = {})
export function chainTrial({ completed, next } = {})
```

`listQueue` returns `{ active: action|null, backlog: action[] }`. Active means `trialStatus === 'active'` and `actionType` is in `PREVENTIVE_ACTION_TYPES`. Evidence-repair never appears as `active`. Backlog preserves input order of non-active proposals/actions.

`budget` must include all of:

- `scope` (truthy)
- `effort` finite number `> 0`
- `timeBudget` finite number `> 0`
- `checkpoint` parseable ISO timestamp

`startTrial` rules:

- missing/invalid budget → `{ started: false, reason: 'budget-checkpoint-required', queue: listQueue({ actions }) }`
- candidate not approved → `{ started: false, reason: 'approval-required', queue }`
- candidate `actionType === 'evidence-repair'` → `{ started: false, reason: 'evidence-repair-not-a-trial', queue }` (repair may proceed outside the trial slot; do not occupy `active`)
- another preventive action already `trialStatus === 'active'` → `{ started: false, reason: 'one-active-trial', activeId, queue }`
- `executionAuthority` would be `{ allowed: false }` when `candidate.access` is provided and unavailable → `{ started: false, reason: 'authority-unavailable', recommendation: true, queue }` without occupying the slot
- Success: `{ started: true, action: { ...candidate, trialStatus: 'active', budget }, queue }` with previous active unchanged (there was none). Do not mutate `actions` or `candidate`.

`chainTrial` **always** `{ chained: false, reason: 'no-automatic-trial-chaining' }`.

### Revise (`prevention/revise.mjs`)

```js
export function isMaterialScopeChange(previous, next)
export function reviseAction({ action, revision, approval } = {})
```

Material when `digestOf` of `{ actionType, supportedGap, hypothesis, scope }` differs between `previous` and `next` (the revision body). Intended-check-only changes are not material.

Material revision without an approval bound to the **new** `revision.version` / `revision.digest` / `revision.evidenceDigest` via the same `approveAction` binding rules → `{ revised: false, reason: 'renewed-approval-required' }`.

Success appends the previous version onto `action.history`, sets `state: 'revised'`, updates version/digest/scope, and keeps `trialStatus`. Never deletes history.

### Withdraw (`prevention/withdraw.mjs`)

```js
export function withdrawClaim({ action, reason, evidence } = {})
```

- `reason` not in `WITHDRAWAL_REASONS` → `{ withdrawn: false, reason: 'unknown-withdrawal-reason' }`
- Success: `{ withdrawn: true, action: { ...action, state: 'withdrawn', currentClaim: { status: 'withdrawn', reason, evidence, withdrawnAt }, history: [...prior history, withdrawal event] } }`
- Previous proposal/approval/verification bodies remain in `history`. Do not mutate `action`.

## Adoption (`prevention/adoption.mjs`) **QNT-16**

```js
export function measureAdoption({ eligibleSubsequent, applied, unknownIds, snapshotId, sourceDigests, window } = {})
export function measurePreventiveExecution({ requiredCells, executedCells, snapshotId, sourceDigests, window } = {})
```

Both return a `buildMetricRecord`.

Adoption:

- Denominator ids = **every** `eligibleSubsequent` id (`artifactId` or string id), including unknown/not-applied. Never drop unknowns from the denominator.
- Numerator ids = intersection of eligible ids and `applied` ids.
- `missingness.ids` = `unknownIds` if provided, else eligible ids not in `applied` and not explicitly `notApplied`.
- `metricId: 'control-adoption'`, unit `'share'`, value = numerator.count / denominator.count when denominator.count > 0.
- Empty eligible list → `withholdMetric` reason `no-denominator`.

Preventive execution:

- Same pattern on cells. `metricId: 'applicable-preventive-execution'`.

Do not mutate input arrays.

## Evaluation (`prevention/evaluate.mjs`) **QNT-15, QNT-16**

```js
export function freezeEvaluation(spec = {})
export function measureRecurrence({ evaluation, occurrences, exposure, asOf } = {})
export function compareOutcomes({ evaluation, adoptedRows, comparisonRows, interval, compositionChange, exposureComparable } = {})
export function labelEffectiveness({ verification, adoption, recurrence, comparison } = {})
export function evaluateOutcomes(input = {})
export function withholdCausalSavings(_input)
```

### Freeze before outcomes

`freezeEvaluation` required fields: `eligibleScope`, `adoptionStart` (ISO), `exposureUnit`, `recurrenceDefinition`, `observationHorizon` (finite days > 0), `checkpoint` (ISO).

- any missing → `{ frozen: false, reason: 'evaluation-prerequisites-missing' }`
- `inspectedOutcomes === true` → `{ frozen: false, reason: 'outcomes-already-inspected' }`
- success: `{ frozen: true, schemaVersion: EVALUATION_SCHEMA_VERSION, evaluation: { ...required fields, cutoffAt, frozen: true } }`

`cutoffAt` defaults to `adoptionStart`. Callers must freeze before `evaluateOutcomes`. `evaluateOutcomes` with `evaluation.frozen !== true` → `{ status: 'not-evaluable', reason: 'evaluation-not-frozen' }`.

Do not retune `observationHorizon` from observed recurrences. A test must freeze 60 days, pass a recurrence at day 90, and keep the frozen horizon at 60.

### Later tests are not historical predictors **QNT-08 / QNT-16**

`evaluateOutcomes` / `compareOutcomes` must run later predictor-like records through `filterPreReleasePredictors` against `evaluation.cutoffAt`. Post-cutoff tests/RCA/repair measures cannot enter the comparison factor. Missing `availableAt` is excluded, not treated as factor-false.

### Recurrence

`occurrences`: `{ id, familyId, mechanismId, occurredAt, independentlyObserved, historicalReuse }`

Count only rows where:

- `independentlyObserved === true`
- `historicalReuse !== true`
- `occurredAt >= evaluation.adoptionStart`
- mechanism/family matches `evaluation.recurrenceDefinition` when that defines `familyId` / `mechanismId`

Historical episodes (`occurredAt < adoptionStart` or `historicalReuse === true`) are exclusions, not later outcomes.

Exposure:

- missing / non-positive `exposure.quantity` → recurrence metric status `inconclusive`, value `null`, reason `insufficient-exposure`
- immature: `cohortAgeDays({ deliveredAt: adoptionStart, asOf }) < observationHorizon` → `inconclusive`, reason `immature-observation`
- mature with zero counted recurrences → value `0`, status `computed`, **not** an effectiveness success

Return a `buildMetricRecord` with `metricId: 'recurrence'` plus `exclusions` for historical-reuse / out-of-definition rows.

### Outcome comparison

Wrap `describeTwoByTwo`. Rows: `{ id, factor: adopted===true, outcome: recurrence===true }`.

- `claimKind: 'association'` always
- `exposureComparable === false` or `compositionChange === true` → status `not-evaluable`, reason `incomparable-exposure-or-composition`; still include the four counts when rows exist
- JSON / return must not match `/causal-savings|prevented-defect|caused|100%-prevented/i`
- Attach:

```js
causalSavings: { status: 'withheld', reason: 'causal-savings-not-estimated', value: null }
preventedDefects: { status: 'withheld', reason: 'prevented-defect-totals-not-estimated', value: null }
```

`withholdCausalSavings` always returns that `causalSavings` object. Ignore input.

### Effectiveness label

Never `'effective'` / `'prevented'`.

- completion only, or verification not `verified`, or adoption denominator empty/withheld → `'not-evaluable'` reason `completion-is-not-effectiveness` when verification/adoption missing; otherwise `'inconclusive'`
- recurrence reason `insufficient-exposure` or `immature-observation` → `'inconclusive'`
- zero recurrence even when mature → still `'inconclusive'` (zero is not proof of prevention)
- comparable mature association with both groups present → `'observed-association'`
- incomparable exposure/composition → `'not-evaluable'`

`evaluateOutcomes` composes freeze check, predictor filter, recurrence, comparison, effectiveness, and `withholdCausalSavings`. Include `costs` pass-through when provided (`executionTime`, `falseAlarms`, `maintenance`, `reviewDelay`).

## Metrics (`prevention/metrics.mjs`) slice 5

```js
export function measureThroughput({ actions, asOf } = {})
export function measureDetectionVerification({ actions } = {})
export function measureProcessVerification({ actions } = {})
export function measureRepairVerification({ actions } = {})
export function assemblePreventionMetrics(input)
```

Throughput: counts per `ACTION_STATES` plus `openAgeDays` for states that are not `withdrawn`/`retired`/`rejected`. Metric id `approval-completion-throughput`. This may be a structured object rather than a single rate if a rate would hide the counts; still go through `buildMetricRecord` for the count snapshot (`unit: 'count'`).

Detection verification: numerator = approved detection actions with `verification.status === 'verified'`; denominator = approved detection actions eligible for replay (`replayEligible !== false`). Also return `ineligible` / `unknown` counts. Metric id `mechanism-detection-verification`.

Process verification: same pattern for execution-selection + signal-handling, metric id `process-control-verification`.

Repair verification: restored identity/completeness among evidence-repair actions. Must set `preventsDefects: false` on the record (extra field allowed). Metric id `evidence-repair-verification`.

`assemblePreventionMetrics` returns these plus adoption, execution, recurrence, and observed-outcome-comparison records when inputs exist. Observed-outcome-comparison uses the comparison wrapper, never a causal savings value.

## Dossier and snapshot (slice 5)

```
snapshots/<id>/
  prevention/
    actions.json
    trials.json
    evaluations.json
    metrics.json
    dossiers/<actionId>.json
```

```js
export function buildPreventionDossier({ action, verification, trial, adoption, evaluation, outcomes, names })
```

Sanitize every string via `sanitizeEvidenceText`. Include sole-approver binding (role, proposal version/digest, evidence digest, `reviewKind: 'self-review'`), independent-audit refusal, action type and its actual verification kind/status, trial/backlog/budget/checkpoint, revision/withdrawal history, adoption counts/denominator, recurrence with exposure/maturity reason, comparison as association, withheld causal savings, blocked/inconclusive/ineffective-completion states.

Never write customer names, `INC`, `SN`, or credentials into the dossier.

`writePreventionSnapshot` / `readPreventionSnapshot` analog to investigation write. Wire `writeAnalyticsSnapshot` / `readAnalyticsSnapshot` / `computeAnalytics` to attach `prevention` when `input.prevention` is present **without changing existing metric arithmetic**.

`preventionSnapshotBundle(analytics)` returns null when no prevention payload exists.

## Export

`exportTestPlanning` gains optional `prevention` from analytics:

```js
prevention: {
  actions: [{ actionId, actionType, state, verificationStatus, adoptionStatus, outcomeStatus, effectiveness }],
  trial: { activeId, backlogIds },
  metrics: summarizeMetrics(preventionMetrics),
}
```

Omit the key when prevention is absent so existing payloads stay stable. `assertExportClean` still applies. JSON must not contain causal-savings values, customer names, or `INC`/`SN`.

## Isolation

Production `scripts/lib/**` must not import `skills/qa-plan-gap-miner`, `skills/customer-defect-triage`, or `tools/knowledge-dashboard`. Extend `scripts/test/runtime/isolation.test.mjs` with a Gap-miner import ratchet (same walk as the existing triage/dashboard check).

## Tests

Acceptance IDs **must appear in test titles** for Stage 7 A1: **QNT-14**, **QNT-15**, **QNT-16**. Keep existing QNT-08 predictor tests passing.

Golden association for outcomes: reuse `goldenTwoByTwoRows()` from analytics fixtures when comparing adopted vs comparison (RR=6, RD=25pp) as `claimKind: 'association'` with withheld causal savings.

Freeze fixture objects. Assert inputs unchanged after each call.

TDD: failing test first. Modules < 200 lines. Functions < 50. Pure compute except `prevention/write.mjs`. `const` by default. No axios. No classes with mutable state.

## Out of this stage

- Manager UI charts/drawers for prevention (Stage 8)
- Production refresh / live Jira / live Gap-miner publication
- Automatic acceptance / automatic field qualification
- Automatic trial chaining
- Causal savings / prevented-defect totals / population causal-effect estimates
- Customer-first discovery formula
- HTTP routes for prevention dossiers (readers can be Stage 8)
