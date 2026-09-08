# Stage 8 manager experience and controlled migration contract

Shared API for one coherent snapshot across manager, clerk, drawers and exports, plus shadow migration / cutover / rollback. Implementers must not invent competing decision tokens, provenance labels, diff axes, or attribution kinds.

Repo root: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s8`
Skill: `skills/customer-defect-trends/`
Layout: `docs/agents/skill-layout.md` and `docs/design/customer-defect-trends/structured-layout.md`
Authority: plan §Stage 8; quantitative-contract.md §§9–10; issues/07-prevention-and-manager-decisions.md Answer; v2 §§9 and 12.

Do not start a production refresh. Do not enable automatic acceptance. Do not auto-clear releases. Do not estimate causal savings or prevented-defect totals. Do not conflate implementation completion with customer benefit. Do not import `skills/customer-defect-triage/**`, `tools/knowledge-dashboard/**`, or `skills/qa-plan-gap-miner/**`. Do not write under the production Trends root except the named E1/E2 verification paths. Do not commit. Do not bump VERSION/CHANGELOG. Do not touch `docs/handoffs/evidence/qpo-clarification/` or untracked `.scratch/customer-defect-enhancements/s3-*` / `s4-*` / `s5-*` files.

Preserve separate manager (`/`) and clerk (`/overlay`) roles. Manager has no accept control. Clerk remains the only stamp surface.

Reuse `withPin` / `pinFields` from `http/pin.mjs`. Reuse `summarizeMetrics` / `summarizeOverlapForExport`. Reuse `readAnalyticsSnapshot`. Reuse `buildDriverDossier` / `buildPreventionDossier` (do not re-sanitize with a second algorithm). Reuse `listQueue`, `labelEffectiveness`, `withholdCausalSavings`, `executionAuthority`. Reuse `diffCalendarPolicies` / `CURRENT_CALENDAR_POLICY`. Reuse `writeJsonAtomic`. Reuse `digestOf` only for new migration event bodies, never to backfill legacy evidence hashes.

Existing tests must keep passing. Extend them; do not weaken them. Modules < 200 lines. Functions < 50. `static/app.js` (196), `scripts/cli.mjs` (197), `static/components.css` (203), `static/overlay.css` (233) are already at or over the line budget — split rather than grow.

## Versions

```js
export const MANAGER_SCHEMA_VERSION = 'customer-defect-trends-manager/v1' // keep; do not bump
export const MIGRATION_SCHEMA_VERSION = 'customer-defect-trends-migration/v1'
export const MIGRATION_EVENT_SCHEMA_VERSION = 'customer-defect-trends-migration-event/v1'
export const SHADOW_REPORT_SCHEMA_VERSION = 'customer-defect-trends-shadow-report/v1'
```

Keep prevention / investigation / analytics schema versions unchanged.

## Frozen vocabularies

Add to `prevention/schema.mjs` (do not fork a second list):

```js
export const MANAGER_DECISIONS = Object.freeze([
  'prioritize-evidence-repair',
  'prioritize-investigation',
  'fund-scoped-trial',
  'expand-adoption',
  'revise-control',
  'retire-control',
  'wait-for-evidence',
])

export const UNMET_CONDITION_CODES = Object.freeze([
  'no-action',
  'approval-required',
  'budget-checkpoint-required',
  'one-active-trial',
  'authority-unavailable',
  'verification-not-verified',
  'mechanism-unproven',
  'evaluation-prerequisites-missing',
  'insufficient-exposure',
  'immature-observation',
  'adoption-incomplete',
  'renewed-approval-required',
  'evidence-repair-incomplete',
  'incomparable-exposure-or-composition',
])
```

Add to `migration/schema.mjs`:

```js
export const LEGACY_PROVENANCE = Object.freeze([
  'legacy-accepted',
  'legacy-draft',
  'unknown-origin',
])

export const DIFF_AXES = Object.freeze([
  'population',
  'calendar',
  'timing',
  'classification',
  'source-completeness',
])

export const CHANGE_ATTRIBUTION = Object.freeze([
  'source-update',
  'parser-change',
  'policy-change',
  'rubric-change',
  'membership-change',
])

export const MIGRATION_ACTIONS = Object.freeze([
  'shadow',
  'cutover',
  'rollback',
])
```

Forbidden strings on manager/prevention/export payloads: `effective`, `prevented`, `100%-prevented`, `causal-savings`, `caused`, `automatic-release-clearance` as a true flag. Association is allowed. `automaticReleaseClearance` is always `false`.

## Slice ownership (do not cross)

| Slice | Owns (create/extend only these) |
|---|---|
| 1 | `prevention/recommend.mjs`; `prevention/schema.mjs` vocab only; `prevention/assemble.mjs` attach recommendations; `projection/health.mjs`, `projection/quantitative.mjs`; extend `projection/{project,write}.mjs`; `http/{investigation,prevention}.mjs`; extend `http/{router,serve,metrics}.mjs` only as needed; extend `export/testPlanning.mjs`; `scripts/test/runtime/acceptanceIds.test.mjs`; mirrored tests. No CLI verbs. No static UI. No SKILL/layout. |
| 2 | Manager static quantitative panels, health strip, findings, denominator/numerator drawers, shared calendar count scale, policy caption. Extend `static/{app.js,api.js,state.mjs,render-shell.mjs,render-drawer.mjs}` by splitting if over budget. New `static/render-health.mjs`, `render-metrics.mjs`, `render-findings.mjs`, `render-members.mjs`, `metrics.css`. Browser unit tests + fixture-server injection. No prevention recommendation cards. |
| 3 | Manager prevention recommendation UI: `static/render-prevention.mjs`, prevention.css; wire `app.js`/`api.js` to `/api/prevention`. Tests that trial/expand/revise/retire copy exposes unmet conditions and costs and never auto-clears a release. |
| 4 | New `scripts/lib/migration/{schema,provenance,axes,attribute,shadow,cutover,rollback,report,paths,events}.mjs` + mirrored tests. CLI verbs `shadow-migrate`, `cutover`, `rollback` (extract `cli.mjs` dispatch if needed). E2 markdown. May add `migration/` to structured-layout.md only. |
| 5 | Clerk remaining packet fields + overlay panels; Playwright A2 journeys; SKILL.md; complete structured-layout static/http/migration listing; E1 screenshots under the s8 Playwright root. |

## 1. Manager recommendation (`prevention/recommend.mjs`)

```js
export function recommendDecision(input = {})
```

Pure. Do not mutate `input`. First matching rule wins:

| # | When | `decision` | unmet `code`s |
|---|---|---|---|
| 0 | no `action` | `wait-for-evidence` | `no-action` |
| 1 | `actionType === 'evidence-repair'` and verification not `verified` | `prioritize-evidence-repair` | `evidence-repair-incomplete` and `verification-not-verified` when status is unverified/blocked |
| 2 | preventive or repair with explicit unproven hypothesis (`hypothesis.explicit === true` and not `hypothesis.proven`) and proofStatus in `absent`/`blocked`/`inconclusive`/`unverified` | `prioritize-investigation` | `mechanism-unproven` |
| 3 | preventive and not approved (`state` not in `approved`/`revised`/`implemented`, and no `approval`) | `fund-scoped-trial` | `approval-required` |
| 4 | approved preventive, `queue.active` is a different action | `wait-for-evidence` | `one-active-trial` |
| 5 | approved preventive, not the active trial, budget missing/invalid (reuse `startTrial`'s budget rules: scope, effort>0, timeBudget>0, ISO checkpoint) | `fund-scoped-trial` | `budget-checkpoint-required` |
| 6 | approved preventive, not active, valid budget, `executionAuthority` not allowed | `fund-scoped-trial` | `authority-unavailable` |
| 7 | approved preventive, not active, valid budget, authority allowed or access omitted | `fund-scoped-trial` | `[]` |
| 8 | this action is active/implemented and verification not `verified` | `wait-for-evidence` | `verification-not-verified` |
| 9 | verified, adoption withheld/empty denominator or numerator < denominator | `expand-adoption` | `adoption-incomplete` (and `insufficient-exposure` when adoption/recurrence reason is that) |
| 10 | effectiveness/recurrence reason `insufficient-exposure` or `immature-observation` | `wait-for-evidence` | that code |
| 11 | comparison `incomparable-exposure-or-composition` | `wait-for-evidence` | `incomparable-exposure-or-composition` |
| 12 | `state === 'withdrawn'` or withdrawal reason `contradictory-replay` / `burdensome-false-alarms` | `retire-control` | `[]` (history retained on the action; do not drop it) |
| 13 | withdrawal reason `material-applicability-change` or `missed-execution`, or `state === 'revised'` without renewed approval | `revise-control` | `renewed-approval-required` when approval is missing |

Return shape (frozen field names):

```js
{
  actionId,
  decision,                 // MANAGER_DECISIONS
  unmetConditions: [{ code, detail }],
  costs: {
    executionTime: input.costs?.executionTime ?? null,
    falseAlarms: input.costs?.falseAlarms ?? null,
    maintenance: input.costs?.maintenance ?? null,
    reviewDelay: input.costs?.reviewDelay ?? null,
  },
  automaticReleaseClearance: false,
  completionIsNotBenefit: true when implemented/complete without verified+adequate exposure, else false,
  effectiveness: labelEffectiveness(...) when enough input, else { label: 'not-evaluable', reason: 'completion-is-not-effectiveness' },
}
```

`detail` is a short code-echo string, not customer names. JSON must not contain `effective`/`prevented` as a label. `assemblePrevention` attaches `recommendations: actions.map(action => recommendDecision({ action, queue, ... }))`.

## 2. Snapshot health and quantitative projection

`projection/health.mjs`:

```js
export const CALENDAR_POLICY_CAPTION = 'Report-build calendar is same-month YY.MM. Chart inclusion is independent of Defect Release assignment. A changed chart after calendar migration is a policy change, not a newly discovered quality trend.'

export function projectHealth({ pointer, current, sourceFailures } = {})
```

```js
{
  snapshotId: pointer?.snapshotId ?? current?.snapshotId ?? null,
  reviewRevision: Number.isFinite(pointer?.reviewRevision) ? pointer.reviewRevision : (current?.reviewRevision ?? 0),
  refreshStatus: current?.refreshStatus ?? pointer?.refreshStatus ?? null,
  fullRefreshComplete: current?.fullRefreshComplete === true,
  lastSuccessfulRefreshAt: current?.publishedAt ?? pointer?.publishedAt ?? null,
  calendarPolicyVersion: CURRENT_CALENDAR_POLICY,
  calendarPolicyCaption: CALENDAR_POLICY_CAPTION,
  sourceFailures: Array.isArray(sourceFailures) ? sourceFailures.map(({ source, status, reason }) => ({ source, status, reason })) : [],
}
```

`projection/quantitative.mjs`:

```js
export function projectQuantitative(analyticsBundle = {})
```

Returns `{ metrics, overlap, findings, investigation, prevention }` using `summarizeMetrics` / `summarizeOverlapForExport`. Findings list is `{ familyId, hypothesisId, claimKind, proofStatus, nEligible, riskDifference, riskRatio, uncertainty }` only. Investigation uses `summarizeBatch` when `batch.cases`/`selected` exist, otherwise the stored batch summary fields. Prevention summary is `{ trial: { activeId, backlogIds }, metrics, recommendations, automaticReleaseClearance: false }`. Omit empty investigation/prevention as `null`. Never copy customer names, INC/SN, or `hasServiceNowCase`.

`projectRecords` grows by attaching `health` and replacing today's thin `analytics` with `projectQuantitative` plus existing `summarizeMetrics` compatibility (`analytics.metrics` still present). Keep `MANAGER_SCHEMA_VERSION`. Keep `decisions: summarizeDecisions(records)`.

`writeManagerProjection` loads the full snapshot via `readAnalyticsSnapshot(outputRoot)` instead of metrics-only. Pass `pointer` into `projectHealth`.

## 3. HTTP

Pin every success payload with `withPin` (snapshotId, reviewRevision, refreshStatus, fullRefreshComplete).

| Method | Path | Body |
|---|---|---|
| GET | `/api/investigation` | pin + investigation list (batch + findings summaries) |
| GET | `/api/investigation/:familyId` | pin + dossier; 404 `investigation_missing` |
| GET | `/api/prevention` | pin + trial + summarized metrics + recommendations + `automaticReleaseClearance: false` |
| GET | `/api/prevention/:actionId` | pin + dossier + that action's `recommendDecision` result; 404 `prevention_missing` |

Follow `http/metrics.mjs`: inject readers, default to published snapshot via `readInvestigationSnapshot` / `readPreventionSnapshot`. Wire in `router.mjs` and `serve.mjs` `diskReaders`. If `serve.mjs` would exceed 200 lines, extract `http/diskReaders.mjs`.

Existing `/api/metrics`, `/api/manager`, overlay routes keep working and keep pinning the same CURRENT snapshot. `/api/manager` body includes `health` and quantitative summaries once projection writes them.

Leakage tests: JSON must not match `/Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/`.

## 4. Export

Optional `investigation` key on `exportTestPlanning`, omitted when absent, same pattern as `prevention`. Shape:

```js
{
  batch: { selected, completed, proven, contradicted, inconclusive, blocked }, // counts only (.value)
  findings: [{ familyId, claimKind, proofStatus }],
}
```

`assertExportClean` still holds. No causal savings field. Existing tests that expect no `prevention` when absent stay green; add the same for `investigation`.

## 5. Acceptance ID registry

`scripts/test/runtime/acceptanceIds.test.mjs` walks `skills/customer-defect-trends/scripts/test/**/*.{mjs,js}` and fails if any of CAL-01–04, EVD-01–09, RCA-01–06, REV-01–06, REF-01–12, INT-01–05, QNT-01–16 is absent from file text. Also fails if `it.skip` / `test.skip` / `describe.skip` / `xit` / `xtest` is used on a title containing one of those IDs. Do not invent new cases to satisfy the scanner — all 58 IDs already exist.

## 6. Manager UI (slices 2–3)

Existing aesthetic is the night-shift foundry ledger (`theme.css`: warm paper `--ground #f2ead8`, Source Serif 4 / Source Sans 3 / IBM Plex Mono). New panels must match that system. Do not introduce Inter, purple gradients, or a second visual language.

- Health strip: snapshot id, review revision, refresh status, last successful time, source failures, calendar policy caption. Unknown/proposed/conflicted counts from `decisions`.
- Metrics table: metricId, status, value or `unknown`/`withheld` + reason, numerator/denominator counts. Click opens drawer with **numerator members and denominator members** (ids from `/api/metrics/:id`). Withheld metrics are visible, not drawn as zero.
- Findings: claimKind `association` unless CDA proof says otherwise; show interval or `not-estimable`; no causal wording. Click opens investigation dossier drawer (`/api/investigation/:familyId`).
- Volume trend: when Report-build and Release assignment are both visible, use **one shared count scale** (`niceMax` of both series). Dual independent axes that equalize different magnitudes are forbidden. Different units (lead-time days vs ticket counts) stay on separate tabs. Label denominators.
- Prevention cards (slice 3): proposed `decision`, unmet conditions, costs, effectiveness label from the contract (`inconclusive` / `observed-association` / `not-evaluable`). Copy must say completion is not customer benefit. No button that clears a release. No accept control on `/`.

Fixture-server injects analytics/investigation/prevention readers so Playwright can exercise the new regions without a production snapshot.

`app.js` is 196 lines — extract click/tooltip handlers into `static/manager-events.mjs` (or similar) before adding routes.

## 7. Clerk remaining (slice 5)

Extend `evidenceSummary` (keep existing fields) with:

```js
{
  failedGate: lookup.failedGate ?? assessment.failedGate ?? null,
  sourceVersion: lookup.sourceVersion ?? lookup.planned?.version ?? null,
  testedIdentity: lookup.testedIdentity ?? lookup.executed?.artifactId ?? null,
  deliveredIdentity: lookup.deliveredIdentity ?? lookup.delivered?.artifactId ?? null,
  nextAction: lookup.nextAction ?? assessment.nextAction ?? null,
}
```

Render them on the evidence packet. Conflict panel already covers changed-since-review. Blind audit and paused-refresh banner stay. Per-field review stays. Still no manager accept.

## 8. Migration

Honest legacy import — never invent confidence, reviewer, planVersion, or evidenceDigest:

```js
export function classifyLegacyProvenance({ acceptedAt, draft } = {})
// acceptedAt present → 'legacy-accepted'
// else draft present → 'legacy-draft'
// else 'unknown-origin'

export function importLegacyField({ value, provenance })
// { value, provenance, confidence: null, reviewer: null, planVersion: null, evidenceDigest: null }
```

Five-axis diff (`migration/axes.mjs`) compares two snapshot-shaped bundles:

| Axis | Compare |
|---|---|
| population | active key sets: added / removed / unchanged |
| calendar | `diffCalendarPolicies` plus assignment buckets; record `beforePolicy` / `afterPolicy` |
| timing | nDone, nLeadTimeMeasured, nMissingDuration, nInvalidDuration, and per-key firstToDoneAt changes |
| classification | decision-state counts and rcaClass/deliverySurface/capability value changes |
| source-completeness | evidence status counts (unknown/truncated/optional-unavailable vs complete) |

`attributeChanges(diff)` assigns every non-empty difference one `CHANGE_ATTRIBUTION`. Rules: calendar policy id change → `policy-change` (parser token change with same policy id → `parser-change`); key add/remove → `membership-change`; evidence receipt digest change → `source-update`; classification change with unchanged evidence digest → `rubric-change`. Do not leave an unassigned difference.

Shadow (`runShadow({ baselineRoot, shadowRoot, reportPath })`): **never writes into `baselineRoot`**. Writes a report JSON under `shadowRoot` via `writeJsonAtomic`. Baseline may be a previous snapshot tree.

Cutover (`cutover({ outputRoot, fromSnapshotId, toSnapshotId })`): points `CURRENT.json` at `toSnapshotId` only if that snapshot exists; appends a migration event; **does not** enable `canAutoAccept`; certified automatic groups stay empty without a separate authorization object that still cannot be invented here (tests pass `authorization: null` → no auto-accept). Overlay-accepts and review events are not rewritten.

Rollback (`rollback({ outputRoot, toSnapshotId })`): restores CURRENT to `toSnapshotId` (must exist); appends event `action: 'rollback'`; preserves `overlay-accepts.jsonl` and `reviews/events.jsonl` byte-for-byte.

Events: append-only `migration/events.jsonl` under the output root (`migration/events.mjs`). Schema includes schemaVersion, action, fromSnapshotId, toSnapshotId, at, reportDigest.

CLI:

```
shadow-migrate --baseline-dir DIR --output-dir DIR
cutover --output-dir DIR --from ID --to ID
rollback --output-dir DIR --to ID
```

Extract dispatch from `cli.mjs` if the entry file would exceed 200 lines (`scripts/lib/runtime/cliDispatch.mjs` is fine). `parseArgs` may grow `--baseline-dir`, `--from`, `--to`.

## 9. Leakage and isolation

Same leakage regex as HTTP/export tests. Isolation tests already forbid triage / knowledge-dashboard / gap-miner; do not regress.

## E1 / E2

- E1 (slice 5, Playwright): primary root `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s8/` at 1440×900 and 390×844 for manager and clerk, including health/metrics/prevention/denominator drawer and clerk blind/correction/paused refresh.
- E2 (slice 4): `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s8/migration-audit.md` generated by **calling** `runShadow` / `attributeChanges` / `importLegacyField` / `cutover` / `rollback` on fixtures — not invented numbers. Must show five axes, every difference attributed, legacy provenance without fabricated hashes, rollback restoring CURRENT, automation not enabled.
