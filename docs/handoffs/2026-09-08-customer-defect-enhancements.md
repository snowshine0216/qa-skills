# Handoff — Customer Defect Trends enhancements

## Goal

Implement the approved Customer Defect Trends enhancements from the v2 document, expanding section 8 into a quantitative release/change → artifact → applicable validation → customer outcome → causal investigation → prevention capability.

## Stage status

- Plan: [.scratch/customer-defect-enhancements/plan.md](../../.scratch/customer-defect-enhancements/plan.md)
- Just closed: **Stage 8 — Complete manager experience and controlled migration** (PR #849, squashed into `codex/customer-defect-enhancements` as `12815bc79`)
- Next: none in the eight-stage plan. Final integration→base PR is opened, not merged.
- Remaining after that: production refresh/activation stays separately authorized. VERSION/CHANGELOG bump belongs on the landing PR if you want it in that merge.
- Integration branch: `codex/customer-defect-enhancements` (worktree kept at `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`)

## Branch + PR

- Integration branch: `codex/customer-defect-enhancements` at `12815bc79`
- Worktree: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills` (kept; currently on integration)
- Stage 8 PR: https://github.com/xuyin_mstr/qa-skills/pull/849 — merged, squash
- Stage 8 sub-branch deleted after merge
- Final integration→base PR: https://github.com/xuyin_mstr/qa-skills/pull/850 — open against `main`, not merged. Production activation remains separate.

## Environment & ports

- Manager/clerk convention is `:4320`. Do not start a production refresh.
- Production data root remains `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/` through shared output resolution.
- This worktree uses a `node_modules` symlink to the main checkout. `vitest/config` resolves.
- Stage 8 evidence:
  - E1: `/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s8/`
  - E2: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s8/migration-audit.md`

## Done (with evidence)

- [x] Eight-stage plan approved; all seven Wayfinder tickets resolved.
- [x] Stage 1 squash-merged: PR #834 → `037dc4272` on `codex/customer-defect-enhancements`.
- [x] Stage 2 squash-merged: PR #835 → `8c7178685` on `codex/customer-defect-enhancements`.
- [x] Stage 3 squash-merged: PR #837 → `646a47347` on `codex/customer-defect-enhancements`.
- [x] Stage 4 squash-merged: PR #840 → `b1e630dd5` on `codex/customer-defect-enhancements`.
- [x] Stage 5 squash-merged: PR #845 → `74baeaaef` on `codex/customer-defect-enhancements`.
- [x] Stage 6 squash-merged: PR #847 → `21a38921b` on `codex/customer-defect-enhancements`.
- [x] Stage 7 squash-merged: PR #848 → `f5b17a37a` on `codex/customer-defect-enhancements`.
- [x] Stage 8 A1 this close: `npm test` — four gates exit 0 (vitest 26171 passed / 21 skipped; isolation 12 suites; bats 165; cleanup-strays).
- [x] Stage 8 A2 this close: Playwright chromium 42 passed, 24.6s.
- [x] Pre-push this close: 162 files, 2805 tests, exit 0.
- [x] E1 confirmed: desktop/mobile manager shows health, withheld metrics (not zeros), association findings, prevention unmet conditions and costs, no automatic release clearance, completion is not customer benefit; denominator drawer lists numerator and denominator ids; clerk shows failed gate, identities, next action, blind audit, paused refresh; shared volume count scale.
- [x] E2 confirmed: five-axis before/after with attributed diffs; legacy accepted/draft/unknown-origin without fabricated hashes; cutover then rollback restores CURRENT; `canAutoAccept` false.
- [x] Stage 8 squash-merged: PR #849 → `12815bc79` on `codex/customer-defect-enhancements`.

## Remaining (ordered)

1. Review and merge https://github.com/xuyin_mstr/qa-skills/pull/850 (opened against `main`, not merged). Bump VERSION/CHANGELOG on that landing if you want them in the merge.
2. Production refresh/activation stays separately authorized. Do not treat this merge as enabling automatic acceptance.
3. After a published snapshot exists, run `project` then `serve` on `:4320` to inspect live manager/clerk.

## Deviations

- Stage PR skipped VERSION/CHANGELOG bump; those belong on the final integration→base ship, not each stage.
- Overlay drafter still uses one-page `getIssueComments`; full comment pagination is used for refresh acquisition. Comment bodies are not stored on the public snapshot (privacy). Per-issue comment/changelog receipts are not yet written under `snapshots/<id>/receipts/issues/`.
- Snapshot `writeProjection(staging)` does not load campaign `drafts/`; HTTP applies drafts on bucket/issue reads. Run `project` after refresh to rebuild manager.json with drafts.
- Overlay accept does not take `refresh.lock`. REF-12 covers refresh/refresh lock and surviving `overlay-accepts.jsonl` / `reviewRevision`.
- Unrelated dirty files under `docs/handoffs/evidence/qpo-clarification/` were left unstaged and not merged.
- Combined-source applicability still prefers a post-cutoff planner run over an older Confluence page; `getPage({ version })` does not send `status=historical`; XMind without trustworthy `availableAt` can still contribute planned scenarios.
- Default fixture/CLI refresh assesses in-process (`assessRecord`); `dispatchAssessment` writes a spawn manifest but does not block completion unless `haltForAssessment` is set. Resume does not ingest spawn `work/assessments.json`.
- Live `serve` does not attach probability-sampled `blind` flags; clerk Playwright injects `blind` for BCFR-B001.
- `humanOverlayFromRecord` exists in both `refresh/assess.mjs` and `classification/readerState.mjs`.
- Snapshot write does not persist a separate `overlap.json`; HTTP/export can recompute overlap from family channel flags without `cutoffAt`.
- Several `METRIC_IDS` (churn, spread, test-detection yield, infrastructure-failure share) have helpers/tests but are not emitted on `analytics/metrics.json`.
- Plan-execution completeness is computed then dropped; only `.metrics` is kept on the snapshot.
- `classifyCoverage` plan-execution still sees unfiltered `executedChecks`; shipped applicable pass/execution numerators are cutoff-gated (QNT-08 fix in #845).
- Stage 3 census rows without `observedThrough` can still be treated as observed when `changeToUnit` copies `census.window.asOf`.
- Two-factor contrast rows are not passed through `selectEligibleContrastUnits` (P1). Write path persists dossiers as given; sanitization is `buildDriverDossier`'s job.
- `summarizeBatch` treats `proof` as proven and `budget-exhausted` as completed; blocked count is `status === 'blocked'` only.
- Pre-landing P0 (Stage 6): bare `{ action: 'reuse' }` is not verified reuse. Matching prior/scope must pass `decideCdaReuse`.
- Pre-landing P0 (Stage 7): withdrawing the live trial no longer occupies the one-active-trial slot; `listQueue` ignores `withdrawn`/`retired`/`rejected`.
- `assemblePrevention` does not stamp `effectiveness` onto actions, so export `prevention.actions[].effectiveness` is often null; dossiers still label via `labelEffectiveness`.
- `computeAnalytics` does not inject customer `names` into prevention dossiers; sanitization tests pass `names` explicitly.
- Fixture prevention queue shows `one-active-trial` rather than `budget-checkpoint-required` while a trial is active (first-match table). Unit tests cover the budget rule separately.
- Dual independent volume axes were replaced by one shared ticket count scale (plan §9 / v2 S25).

## Awaiting human confirmation

- none

## Gotchas & landmines

- Customer Defect census differs from internal test findings; do not change membership to manufacture a test/customer denominator.
- Defect Release, report-build calendar, delivered artifacts, deployment/activation and proven introduction remain distinct clocks.
- Live parser is same-month (`monthIndex + 1`). Superseded `shifted-v1` exists only for before/after diffs. Never shift an already-derived `YY.MM` token.
- Chart inclusion (`CALENDAR_FLOOR` 25.10, exclusive ceiling 26.12, no patch) is independent of parsing.
- Do not enable automatic acceptance. Production activation remains a separate authorization. `canAutoAccept` is false without a valid, unexpired, snapshot-bound authorization.
- CLI `refresh` uses `runRefresh` (snapshots + CURRENT). `source/refresh.refresh()` still writes the legacy `outputRoot/records` tree for unit tests.
- `changelog === undefined` is incomplete (no resolutiondate fallback). Callers must omit the field, not pass `null`, for a failed fetch.
- Production root is the primary checkout. Managed-clone `output/` trees are disposable.
- Sole preventive-action approval does not satisfy independent automatic-field qualification. One active trial at a time. Withdrawn/retired/rejected actions do not occupy the slot. Evidence-repair is not a preventive-control trial.
- Customer-first discovery reporting and fitted prediction/population causal estimates remain deferred. Reuse valid CDA; first new investigation batch is at most five families.
- Latest portal/planner/XMind content is not historical coverage. Exhausted or truncated search remains unknown, never `no-test`.
- Conflicted values stay labeled with the human value but are excluded from verified ranking/RCA bars. Proposed drafts still fill manager charts.
- Adding a `.claude/agents/*.agent.md` requires regenerating `.codex/claude-agent-migration.json` via `node scripts/generate-codex-agents.mjs`.
- QPO sibling discovery still caps at newest 12 folders; Trends historical folder walk does not.
- Defect-only input cannot certify a released-change denominator. Omitted `defects` currently behaves like an empty list — do not treat that as a measured zero-escape rate.
- Association is not CDA proof. A large risk ratio with failed counterfactual proof stays an association. Repair, exposure, and introduction roles differ.
- Fixture investigation checks do not authorize live CDA or bypass its reproduction/publication gates.
- `selectEligibleContrastUnits` defaults `proofCoverage` to `selected-only` (not-evaluable population denominator). Pass `proofCoverage: 'census'` for eligible census contrasts.
- Trends investigation imports CDA `validateCausalProof` only; it must not import `skills/customer-defect-triage` or `tools/knowledge-dashboard`. Prevention must not import `skills/qa-plan-gap-miner`.
- Bare `cdaReuse: { action: 'reuse' }` is not verified reuse. Matching prior/scope must pass `decideCdaReuse`.
- Zero recurrence and implementation completion are not prevention. Causal savings stay withheld. Manager must not conflate completion with customer benefit or add automatic release clearance.

## Next command to run

```bash
gh pr view 850 --web
```
