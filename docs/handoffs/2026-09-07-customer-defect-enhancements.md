# Handoff — Customer Defect Trends enhancements

## Goal

Implement the approved Customer Defect Trends enhancements from the v2 document, expanding section 8 into a quantitative release/change → artifact → applicable validation → customer outcome → causal investigation → prevention capability.

## Stage status

- Plan: [.scratch/customer-defect-enhancements/plan.md](../../.scratch/customer-defect-enhancements/plan.md)
- Just closed: **Stage 3 — Acquire historical QA evidence and independent release/change inventories** (PR #837, squashed into `codex/customer-defect-enhancements` as `646a47347`)
- Next: **Stage 4 — Integrate evidence-backed assessment, audit and complete refresh**
  - Milestone: "Every active defect receives a digest-bound current assessment, all readers expose one effective decision state, and automatic acceptance is possible only under a separately approved and audited policy."
- Remaining after that: Stages 5–8 (quantitative cohorts, driver/CDA investigation, prevention, manager experience and migration).
- Integration branch: `codex/customer-defect-enhancements` (worktree kept at `/Users/xuyin/.codex/worktrees/a2cf/qa-skills`)

## Branch + PR

- Integration branch: `codex/customer-defect-enhancements` at `646a47347`
- Worktree: `/Users/xuyin/.codex/worktrees/a2cf/qa-skills` (kept; currently on integration)
- Stage 3 PR: https://github.com/xuyin_mstr/qa-skills/pull/837 — merged, squash
- Stage 3 sub-branch deleted after merge
- Next stage branch to create: `codex/customer-defect-enhancements-s4`
- Final integration→base PR is not opened until Stage 8. Production activation remains separate.

## Environment & ports

- Manager/clerk convention is `:4320`. Do not start a production refresh.
- Production data root remains `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/` through shared output resolution.
- This worktree uses a `node_modules` symlink to the main checkout. `vitest/config` resolves.
- Stage 3 evidence:
  - E1: `/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/verification/enhancements/s3/source-inventory.md`
- Stage 4 focused tests (not yet run as a pass):
  - `npx vitest run skills/customer-defect-trends/scripts/test`
  - `npm run test:isolation`
  - `npx playwright test skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs --project=chromium --workers=1 --output=/Users/xuyin/Documents/Repository/qa-skills/output/playwright/customer-defect-trends/enhancements/s4/test-results`

## Done (with evidence)

- [x] Eight-stage plan approved; all seven Wayfinder tickets resolved.
- [x] Stage 1 squash-merged: PR #834 → `037dc4272` on `codex/customer-defect-enhancements`.
- [x] Stage 2 squash-merged: PR #835 → `8c7178685` on `codex/customer-defect-enhancements`.
- [x] Stage 3 A1 this close: `npx vitest run skills/customer-defect-trends/scripts/test/evidence skills/customer-defect-trends/scripts/test/delivery` — 22 files, 65 tests, exit 0.
- [x] Stage 3 A2 this close: `npx vitest run lib/confluence/tests/read-client.test.mjs skills/qa-summary/scripts/test/planner-artifacts skills/qa-plan-orchestrator/scripts/test/sibling skills/qa-browser-test/scripts/test/coverage-contract` — 70 files, 995 tests, exit 0.
- [x] Stage 3 `npm test` this close: 4 gates, 2318 files / 25768 tests passed, isolation passed, 165 bats passed.
- [x] E1 confirmed: linked case names source/version/time and keeps plan vs execution distinct; no-escape candidate has no feature ticket; missing/truncated history stays unknown.
- [x] Stage 3 squash-merged: PR #837 → `646a47347` on `codex/customer-defect-enhancements`.

## Remaining (ordered)

1. Branch `codex/customer-defect-enhancements-s4` from integration. Implement Stage 4 through TDD implementers: digest-bound assessment for every active defect, one effective decision state on all readers, independent field qualification, protected review/audit, and full-refresh semantics. Automatic acceptance only under separately approved audited policy — do not enable it.
2. Run Stage 4 A1/A2/A3 and capture E1 audit packet, then `/stage-done`.
3. Stages 5–8 as in the plan. Measure source/pilot identities, windows, and audit/prevention configuration under accepted rules.
4. Final integration→base PR is opened, never auto-merged. Production refresh/activation stays separately authorized.

## Deviations

- Stage PR skipped VERSION/CHANGELOG bump; those belong on the final integration→base ship, not each stage.
- Overlay drafter still uses one-page `getIssueComments`; full comment pagination is used for refresh acquisition. Comment bodies are not stored on the public snapshot (privacy). Per-issue comment/changelog receipts are not yet written under `snapshots/<id>/receipts/issues/`.
- Snapshot `writeProjection(staging)` does not load campaign `drafts/`; HTTP applies drafts on bucket/issue reads. Run `project` after refresh to rebuild manager.json with drafts.
- Overlay accept does not take `refresh.lock`. REF-12 covers refresh/refresh lock and surviving `overlay-accepts.jsonl` / `reviewRevision`.
- Unrelated dirty files under `docs/handoffs/evidence/qpo-clarification/` were left unstaged and not merged.
- Stage 3 evidence/census is not wired into `runRefresh` (Stage 4). Combined-source applicability still prefers a post-cutoff planner run over an older Confluence page; `getPage({ version })` does not send `status=historical`; XMind without trustworthy `availableAt` can still contribute planned scenarios. Address these when integrating assessment.

## Awaiting human confirmation

- none

## Gotchas & landmines

- Customer Defect census differs from internal test findings; do not change membership to manufacture a test/customer denominator.
- Defect Release, report-build calendar, delivered artifacts, deployment/activation and proven introduction remain distinct clocks.
- Live parser is same-month (`monthIndex + 1`). Superseded `shifted-v1` exists only for before/after diffs. Never shift an already-derived `YY.MM` token.
- Chart inclusion (`CALENDAR_FLOOR` 25.10, exclusive ceiling 26.12, no patch) is independent of parsing.
- Do not enable automatic acceptance. Stage 4 is the earliest stage allowed to claim v2 §6 full refresh, and only after digest-bound assessments and the audit policy exist. Production activation remains a separate authorization.
- CLI `refresh` uses `runRefresh` (snapshots + CURRENT). `source/refresh.refresh()` still writes the legacy `outputRoot/records` tree for unit tests.
- `changelog === undefined` is incomplete (no resolutiondate fallback). Callers must omit the field, not pass `null`, for a failed fetch.
- Production root is the primary checkout. Managed-clone `output/` trees are disposable.
- Sole preventive-action approval does not satisfy independent automatic-field qualification. One active trial at a time.
- Customer-first discovery reporting and fitted prediction/population causal estimates remain deferred. Reuse valid CDA; first new investigation batch is at most five families.
- Latest portal/planner/XMind content is not historical coverage. Exhausted or truncated search remains unknown, never `no-test`.
- Defect-only input cannot certify a released-change denominator. Omitted `defects` currently behaves like an empty list — do not treat that as a measured zero-escape rate.
- QPO sibling discovery still caps at newest 12 folders; Trends historical folder walk does not.

## Next command to run

```bash
git -C /Users/xuyin/.codex/worktrees/a2cf/qa-skills checkout -b codex/customer-defect-enhancements-s4
```
