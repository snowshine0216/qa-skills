# Slice 5 — metrics, dossier, snapshot write, export, SKILL/layout, E1

Repo: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`
Branch: `codex/customer-defect-enhancements-s7`
You are an implementer. TDD. Do not commit. Do not bump VERSION/CHANGELOG. Do not touch `docs/handoffs/evidence/qpo-clarification/`. Do not dispatch live Gap-miner publication. Do not start a fixture server.

Read first:
- `.scratch/customer-defect-enhancements/s7-contract.md` (Metrics, Dossier and snapshot, Export, Isolation)
- existing `scripts/lib/analytics/{compute,write}.mjs` and tests
- `scripts/lib/export/testPlanning.mjs` and `scripts/test/export/testPlanning.test.mjs`
- `scripts/lib/investigation/{paths,write,dossier}.mjs` as the persistence analog
- `docs/design/customer-defect-trends/structured-layout.md`
- `skills/customer-defect-trends/SKILL.md`
- `scripts/test/runtime/isolation.test.mjs`

Create:
- `skills/customer-defect-trends/scripts/lib/prevention/paths.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/dossier.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/write.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/assemble.mjs`
- `skills/customer-defect-trends/scripts/lib/prevention/metrics.mjs`
- mirrored tests: `scripts/test/prevention/{paths,dossier,write,assemble,metrics}.test.mjs` (combine small path assertions into write.test.mjs if you prefer, but keep coverage)

Extend (keep each file < 200 lines):
- `scripts/lib/analytics/compute.mjs` — attach `prevention` from `assemblePrevention` when `input.prevention` present; do not change existing metric arithmetic
- `scripts/lib/analytics/write.mjs` — persist/read prevention bundle when present
- `scripts/lib/export/testPlanning.mjs` — optional `prevention` key; omit when absent
- `scripts/test/analytics/compute.test.mjs` and `scripts/test/export/testPlanning.test.mjs` — additional cases
- `scripts/test/runtime/isolation.test.mjs` — ratchet: production lib must not import `skills/qa-plan-gap-miner`
- `docs/design/customer-defect-trends/structured-layout.md` — add `prevention/` domain and snapshot files
- `skills/customer-defect-trends/SKILL.md` — one short paragraph: sole-user approval binds proposal/version/evidence; self-review is not independent audit; detection replay / process rehearsal / evidence repair have distinct gates; one active trial; adoption and customer outcomes are separate from completion; insufficient exposure is inconclusive; causal savings withheld; no automatic knowledge publication

Reuse `sanitizeEvidenceText`. Reuse slice 1–4 functions. Atomic JSON via `lib/json-io.mjs` `writeJsonAtomic`. Reuse `summarizeMetrics` for export.

## paths.mjs

```js
export function preventionDir(snapshotRoot)
export function preventionActionsPath(snapshotRoot)
export function preventionTrialsPath(snapshotRoot)
export function preventionEvaluationsPath(snapshotRoot)
export function preventionMetricsPath(snapshotRoot)
export function preventionDossierPath(snapshotRoot, actionId) // reject unsafe actionId like assertSafeMetricId
```

## dossier.mjs / write.mjs / assemble.mjs / metrics.mjs

As the contract. `classifyActionDimensions` may live in assemble.mjs: return implemented / applied / verification / adoption / outcomes separately; never a single linear `effective` from implemented.

`computeAnalytics` when `input.prevention` present returns `prevention` assembled from those modules. Existing compute tests must pass. `fitDriverModel` / investigation outputs stay as they are.

## Tests (IDs in titles)

- `QNT-14` dossier shows sole-user binding, `reviewKind: 'self-review'`, independent-audit not satisfied, and the actual verification kind for detection vs process vs repair
- `QNT-15` dossier/trial snapshot shows one active trial, backlog, budget/checkpoint, withdrawn claim with history retained; completion is not labelled effective
- `QNT-16` written adoption membership includes every eligible subsequent artifact; evaluation frozen fields round-trip; export JSON has no causal savings value and stays `assertExportClean`
- INT-style sanitization: names/credentials/INC/SN stripped from dossier (reuse `Acme Fixture Co` / `INC12345` pattern from investigation dossier tests)
- existing export tests still pass (no `prevention` key when absent)
- isolation test fails if a production module imports `skills/qa-plan-gap-miner`

Do not write under the production Trends root except the E1 markdown path below.

## E1

After tests pass, write the eyeball artifact by **calling** the real functions (not inventing numbers) against fixtures:

`/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s7/prevention-dossier.md`

Create parent dirs as needed. The markdown must make visible: sole-user approval and self-review; distinct verification for detection replay, process rehearsal, and evidence-repair; trial/backlog/effort/checkpoint and revision history; adoption vs recurrence; blocked, ineffective-completion, and inconclusive (insufficient exposure) outcomes; withheld causal savings.

## Verify

```bash
npx vitest run skills/customer-defect-trends/scripts/test/prevention skills/customer-defect-trends/scripts/test/export
```

That is Stage 7 A1. It must exit 0. Modules < 200 lines. Functions < 50.

When done, print: files created/changed, A1 command output summary, E1 path, any deviation from the contract.
