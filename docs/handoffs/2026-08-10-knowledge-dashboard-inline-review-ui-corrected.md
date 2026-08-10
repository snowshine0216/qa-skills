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
- Completed implementation remains as recorded in the paused handoff through the initial renderer/controller pass.
- Paused Task 6 styling/evidence is obsolete where it assumes Feedback buttons or a second confirmation dialog.
- Next milestone: revise the implementation plan against the corrected spec before changing production UI.

## Branch + PR

- Branch: `codex/knowledge-dashboard-inline-review-ui`
- PR: none

## Environment & ports

- Dashboard tests create a fixture server on an ephemeral localhost port.
- Browser evidence belongs under `output/playwright/knowledge-review-center/inline-review-ui/`.
- Install dependencies with `npm install` only if `node_modules` is absent.

## Done (with evidence)

- [x] User approved the corrected state/action mockup on 2026-08-10.
- [x] Current Inventory evidence captured and accepted at the Stage 0 human gate: **Codex user (xuyin)**, `2026-08-10T13:11:14+08:00`, decision **accepted**, note “go ahead”. The manifest records `domain:save-as-state` (Published) and `domain:snapshot-email` (Rejected), each with a verified Inventory-dialog screenshot. See `docs/superpowers/plans/evidence/knowledge-dashboard-inline-review-ui/s0-correction-audit.md`.
- [x] Corrected design records exact action visibility, state transitions, request/workflow preservation, same-page rationale, theme behavior, and regression coverage.
- [x] Earlier safe Markdown, eligibility projection, presentation helper, keyed preview/rationale state, and initial renderer work remain on the integration branch; see the superseded handoff for commit-level evidence.

## Remaining (ordered)

1. Replace the old implementation plan with a task-by-task TDD plan derived from the corrected spec.
2. Make Inventory and Review Center consume one shared non-feedback governance-action resolver.
3. Remove the scoped Feedback/Open controls while retaining Feedback history and backend behavior.
4. Replace the second-modal decision path with same-surface inline submission, error, stale recovery, and refresh behavior.
5. Gate Queue actions on a ready matching preview and define durable retries: reuse the frozen request ID/payload after an unknown network outcome; refresh and use a new request ID after authoritative stale/promotion/request conflicts.
6. Add explicit Draft, Needs review, and Changes requested parity tests for visibility, full request payloads, resulting state, durable events, preview gating, retry ID behavior, and no confirmation modal.
7. Apply theme-token action styling and verify dark/light desktop/mobile states.
8. Run focused suites, browser evidence, `git diff --check`, and full `npm test` before completion.

## Deviations

- The original spec retained Feedback actions and the confirmation dialog. The corrected spec removes those review-surface controls and requires direct inline submission while preserving backend contracts.
- The original spec let Inventory and Review Center compose actions independently. The correction requires one shared resolver to prevent visibility/workflow drift.

## Awaiting human confirmation

- none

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
git status --short && sed -n '1,260p' docs/superpowers/specs/2026-08-10-knowledge-dashboard-inline-review-correction-design.md
```
