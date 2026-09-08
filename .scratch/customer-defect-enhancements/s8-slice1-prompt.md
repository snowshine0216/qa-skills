# Slice 1 — snapshot view-model, HTTP, export, recommendations, acceptance IDs

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s8`
You are an implementer. TDD. Do not commit. Do not bump VERSION/CHANGELOG. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not start a fixture server. Do not write production campaign output. Do not edit `static/` (except you must not). Do not add CLI verbs. Do not edit SKILL.md or structured-layout.md.

Read first:
- `.scratch/customer-defect-enhancements/s8-contract.md` (authority for IDs, signatures, return shapes)
- `docs/agents/skill-layout.md`
- existing `scripts/lib/http/{metrics,router,serve,pin}.mjs` and `scripts/test/http/metrics.test.mjs`
- existing `scripts/lib/projection/{project,write}.mjs` and tests
- existing `scripts/lib/export/testPlanning.mjs` and tests
- existing `scripts/lib/prevention/{schema,assemble,trial,evaluate,approval}.mjs`
- existing `scripts/lib/investigation/{write,batch,dossier}.mjs`
- existing `scripts/lib/analytics/{summarize,write}.mjs`

Create:
- `skills/customer-defect-trends/scripts/lib/prevention/recommend.mjs`
- `skills/customer-defect-trends/scripts/lib/projection/health.mjs`
- `skills/customer-defect-trends/scripts/lib/projection/quantitative.mjs`
- `skills/customer-defect-trends/scripts/lib/http/investigation.mjs`
- `skills/customer-defect-trends/scripts/lib/http/prevention.mjs`
- mirrored tests:
  - `scripts/test/prevention/recommend.test.mjs`
  - `scripts/test/projection/health.test.mjs`
  - `scripts/test/projection/quantitative.test.mjs`
  - `scripts/test/http/investigation.test.mjs`
  - `scripts/test/http/prevention.test.mjs`
  - `scripts/test/runtime/acceptanceIds.test.mjs`

Extend (keep each file < 200 lines; split if needed):
- `prevention/schema.mjs` — add `MANAGER_DECISIONS` and `UNMET_CONDITION_CODES` exactly as the contract
- `prevention/assemble.mjs` — attach `recommendations` from `recommendDecision` per action; do not change metric arithmetic
- `projection/project.mjs` — attach `health` and quantitative summaries; keep `MANAGER_SCHEMA_VERSION`; keep existing `analytics.metrics`
- `projection/write.mjs` — `readAnalyticsSnapshot` instead of metrics-only
- `http/router.mjs` — dispatch investigation + prevention GET
- `http/serve.mjs` — disk readers; extract `http/diskReaders.mjs` if serve would exceed 200 lines
- `export/testPlanning.mjs` — optional `investigation` key; omit when absent
- existing tests: additional cases only; do not weaken

Reuse `withPin`, `summarizeMetrics`, `summarizeOverlapForExport`, `summarizeBatch`, `labelEffectiveness`, `listQueue`, `executionAuthority`, `readInvestigationSnapshot`, `readPreventionSnapshot`, `readAnalyticsSnapshot`, `CURRENT_CALENDAR_POLICY`.

## recommendDecision

Implement the first-match table in the contract. Tests (put IDs in titles):

- QNT-14/15: evidence-repair unverified → `prioritize-evidence-repair`; self-review/independent-audit is not a manager decision; `automaticReleaseClearance` is false
- QNT-15: one-active-trial → `wait-for-evidence` + `one-active-trial`; missing budget → `fund-scoped-trial` + `budget-checkpoint-required`; withdrawn contradictory-replay → `retire-control` and history is not dropped
- QNT-15: implemented without verified+exposure → `completionIsNotBenefit: true` and effectiveness not `effective`
- QNT-16: insufficient-exposure / immature-observation → `wait-for-evidence`; incomparable exposure → that unmet code; costs round-trip; no causal savings key
- unproven explicit hypothesis → `prioritize-investigation`
- approved + valid budget + no active trial → `fund-scoped-trial` with empty unmetConditions
- verified + partial adoption → `expand-adoption`
- do not mutate input

## HTTP

Copy the listen/json/leakage pattern from `scripts/test/http/metrics.test.mjs`.

- GET `/api/investigation` and `/api/prevention` pin the same snapshotId/reviewRevision as `/api/metrics`
- 404 `investigation_missing` / `prevention_missing`
- prevention list includes `automaticReleaseClearance: false` and recommendations
- detail returns dossier + recommendation for that actionId
- leakage regex must not match
- after `runRefresh` with injected analytics/investigation/prevention, CURRENT snapshotId matches (follow the metrics.test refresh case; you may reuse `baseRefresh` + write helpers)

## Projection / export

- manager payload includes `health.calendarPolicyCaption` and `health.calendarPolicyVersion === CURRENT_CALENDAR_POLICY`
- quantitative findings stay `claimKind: 'association'` unless the input finding already has another kind; never upgrade to causal wording
- export omits `investigation` when absent; when present, counts only, `assertExportClean`
- existing export tests still pass

## Acceptance IDs

Walk `skills/customer-defect-trends/scripts/test/**/*.{mjs,js}`. Required: CAL-01–04, EVD-01–09, RCA-01–06, REV-01–06, REF-01–12, INT-01–05, QNT-01–16. Fail on skip of those IDs. Do not add fake tests to satisfy the scanner.

## Verify

```bash
npx vitest run \
  skills/customer-defect-trends/scripts/test/prevention/recommend.test.mjs \
  skills/customer-defect-trends/scripts/test/prevention/assemble.test.mjs \
  skills/customer-defect-trends/scripts/test/projection \
  skills/customer-defect-trends/scripts/test/http \
  skills/customer-defect-trends/scripts/test/export \
  skills/customer-defect-trends/scripts/test/runtime/acceptanceIds.test.mjs
```

Must exit 0. Modules < 200 lines. Functions < 50.

When done, print: files created/changed, command output summary, any deviation from the contract.
