# Handoff

## Goal

Resume the Knowledge Dashboard inline-review refactor using the user-approved correction: Inventory and Review Center share state-driven governance actions, retain their existing workflows, remove only the scoped Feedback/Open controls, and keep Update rationale beside visible content details.

This handoff supersedes `docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-paused.md` wherever the two conflict.

## Binding design

- Corrected spec: `docs/superpowers/specs/2026-08-10-knowledge-dashboard-inline-review-correction-design.md`
- Previous spec (superseded on conflicts): `docs/superpowers/specs/2026-08-10-knowledge-dashboard-inline-review-design.md`
- Existing implementation plan to revise before production changes: `docs/superpowers/plans/2026-08-10-knowledge-dashboard-inline-review-ui.md`
- Approved visual evidence: `.superpowers/brainstorm/65356-1786335730/state-action-parity-v2.html`

## Non-negotiable state/action matrix

| State | Buttons in Inventory and Review Center | Successful result |
|---|---|---|
| Draft | Promote, Request changes, Reject | Published; Changes requested; Rejected, respectively |
| Needs review | Approve, Request changes, Reject | Needs process; Changes requested; Rejected, respectively |
| Changes requested | Keep existing projected Approve, Retract request, Reject | Needs process; Needs review; Rejected, respectively |

- Use one shared pure action resolver across both surfaces.
- Preserve the dedicated promotion workflow for Promote and the existing review-transition workflow for the other decisions.
- Remove only Inventory Record feedback, Review Center Queue Feedback, and Review Center Queue Open.
- Keep Feedback history/tab, feedback APIs/storage, Retrieval Lab feedback, and Lineage reference-opening controls.
- Keep Update rationale in the same content detail dialog/row. Do not open a second confirmation modal.
- Use existing green/amber/red theme tokens for positive/warning/destructive actions; do not hard-code orange.

## Stage status

- Integration branch: `codex/knowledge-dashboard-inline-review-ui`
- Worktree: `/Users/xuyin/.codex/worktrees/a199/qa-skills`
- Corrected implementation Tasks 0–5, their scoped reviews, and the final whole-branch review are complete on the integration branch.
- Final whole-branch fixes preserve Queue staging-proposal details, pin multiple concurrently acted Queue rows under a retained filter, keep content visible during pending/retry state, and split controller/governance responsibilities to meet repository size gates.
- The integration branch is pushed and merge-ready from the corrected design perspective; PR #691 targets `main` and must not be auto-merged.

## Branch + PR

- Branch: `codex/knowledge-dashboard-inline-review-ui`
- PR: https://github.com/xuyin_mstr/qa-skills/pull/691

## Environment & ports

- Dashboard tests create a fixture server on an ephemeral localhost port.
- Browser evidence belongs under `output/playwright/knowledge-review-center/inline-review-ui/`.
- Install dependencies with `npm install` only if `node_modules` is absent.

## Done (with evidence)

- [x] User approved the corrected state/action mockup on 2026-08-10.
- [x] Current Inventory evidence captured and accepted at the Stage 0 human gate: **Codex user (xuyin)**, `2026-08-10T13:11:14+08:00`, decision **accepted**, note “go ahead”. The manifest records `domain:save-as-state` (Published) and `domain:snapshot-email` (Rejected), each with a verified Inventory-dialog screenshot. See `docs/superpowers/plans/evidence/knowledge-dashboard-inline-review-ui/s0-correction-audit.md`.
- [x] Corrected design records exact action visibility, state transitions, request/workflow preservation, same-page rationale, theme behavior, and regression coverage.
- [x] Earlier safe Markdown, eligibility projection, presentation helper, keyed preview/rationale state, and initial renderer work remain on the integration branch; see the superseded handoff for commit-level evidence.
- [x] Replaced the superseded implementation plan with the corrected TDD plan and completed all staged tasks: shared resolver, direct inline attempts/retry/recovery, durable and browser parity coverage, token styling, responsive/a11y evidence, and final Queue visibility fixes.
- [x] Final branch review is clean after `d6af3575`: no Critical or Important findings; focused controller/presentation regression checks passed 78/78 and `git diff --check` passed.
- [x] Full scoped visual verification passed: 814 browser tests passed with 8 intentional skips; semantic token, desktop/tablet/mobile, direct-action, no-modal, durable, and Queue concurrency evidence are captured below `output/playwright/knowledge-review-center/inline-review-ui/`.
- [x] Ship review found and fixed partitioned Draft eligibility path loss with a red/green server regression; the full server plus promotion suites passed 62/62.
- [x] Fresh browser verification passed 813 cases with 8 intentional skips before exposing one MX-03 proposal-height failure; the scoped CSS fix then passed the affected cross-project matrix 11/11 with 8 intentional skips. The pre-push core gate passed 2,478/2,478.
- [x] Pushed `codex/knowledge-dashboard-inline-review-ui` and opened PR #691 against `main` at version `0.16.43.0`.

## Remaining

- Repository-wide `npm test` remains externally red. The prior uncontended run recorded 10 stale/timeout failures; a fresh run overlapping another full-suite process produced 19,139 passes and 126 timeout/subprocess failures across 21 files. Two modal-era `knowledgeOpsOracle` expectations are intentionally stale after removing Review & feedback UI. Isolation, bats, cleanup, all changed dashboard suites, browser verification, and the pre-push core gate passed. Repair repository-wide contention and stale tests only as a separate maintenance task.
- PR #691 awaits review and the operator's merge decision. Do not merge it automatically.

## Deviations

- The original spec retained Feedback actions and the confirmation dialog. The corrected spec removes those review-surface controls and requires direct inline submission while preserving backend contracts.
- The original spec let Inventory and Review Center compose actions independently. The correction requires one shared resolver to prevent visibility/workflow drift.

## Awaiting human confirmation

- Review and merge decision for PR #691.

## Stage 0 evidence resolution

- The first helper run exposed that `page.goto()` completed before client-side Inventory rows attached. The ignored helper now waits for each exact escaped `data-id`, still requires exactly one match, and captured both dialogs plus the unmodified API manifest successfully. The focused baseline suites passed 54/54 tests; see the Stage 0 audit for exact commands and outputs.

## Gotchas & landmines

- Do not delete feedback APIs, durable feedback data, the Feedback tab/history, Retrieval Lab feedback, or Lineage reference-opening controls.
- Do not infer normal review actions from display labels; trust projected `available_actions`. Promote remains the dedicated current/governable Draft gate.
- Do not change `reviewTransitionService`, `draftPromotion`, request payload fields, durable event shapes, reservation/idempotency behavior, or stale/conflict codes.
- Keep `reviewCenterPresentation.js` in `STATIC_ASSETS`.
- A digest mismatch must not reuse the prior digest’s rationale or content.
- Queue actions must stay disabled until their matching preview is ready and visible; rationale text alone is insufficient.
- Unknown-outcome retries reuse the identical request ID and payload. Authoritative stale/promotion/request conflicts require refresh and a new request ID.
- The current branch includes paused styling/test stabilization work; review it against the corrected spec before retaining it.

## Next command to run

```bash
gh pr checks 691
```
