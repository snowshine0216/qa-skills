# Handoff

## Goal

Complete the Knowledge Dashboard inline-review UI refactor while preserving the current backend review/promotion/feedback workflows, state transitions, durable trace, and mutation contracts.

This handoff supersedes the currently approved visual behavior where it conflicts with the user rejections below.

## User rejections and binding requirements

### 1. Inventory → Open detailed modal

- Keep review input and actions **inside the opened artifact detail modal**, immediately beside/below the exact rendered content.
- The reviewer must keep seeing the exact content while entering a rationale for **Promote, Request changes, or Reject**.
- **Never jump to another modal** to enter or confirm the rationale. The frontend may change interaction placement, but it must call the existing backend workflow with unchanged transition semantics and request fields.
- Remove **Record feedback** from this Inventory detail experience.
- Keep Markdown in a bounded, scrollable rendered Markdown viewer. For non-Markdown content, preserve the exact bounded text/structured fallback.

### 2. Review Center

- The expanded details must show, where applicable, both existing staging-proposal sections:
  - **Candidate publication** with its **relative local path**.
  - **Bounded source proposal JSON** with its **relative local path**.
- Markdown artifacts must use the rendered Markdown preview rather than raw Markdown source.
- Do **not simplify existing review decisions**: retain **Approve**, **Request changes**, and **Reject** for the applicable Review Center candidate state.
- Remove **Feedback** and **Open** from Review Center rows.
- Do not change backend workflow, state transitions, durable journals, append-only feedback storage, expected digest/version validation, or API request contracts. This is a UI refactor only.

## Stage status

- Plan: `docs/superpowers/plans/2026-08-10-knowledge-dashboard-inline-review-ui.md`
- Integration branch: `codex/knowledge-dashboard-inline-review-ui` at `/Users/xuyin/.codex/worktrees/a199/qa-skills`
- Completed and reviewed:
  - Task 1 — safe server-side Markdown preview boundary.
  - Task 2 — queue action-eligibility projection.
  - Task 3 — pure presentation helpers (including special-action gates).
  - Task 4 — keyed preview/rationale state and stale-preview recovery.
  - Task 5 — initial dialog/queue composition; reviewed fixes for accessible labels and projected eligibility.
- Paused:
  - Task 6 — browser styling/evidence. The active subagent was intentionally interrupted after the user changed requirements.
- Next stage milestone from the old plan: “The approved dialog and six-cell queue layout are accessible, contained, and responsive in both themes.” Replan it against the binding requirements above before continuing.

## Branch + PR

- Current integration branch: `codex/knowledge-dashboard-inline-review-ui`
- PR: none
- The current worktree must remain on this integration branch. The user explicitly requested that all work be committed here before a new session resumes.

## Environment & ports

- Dashboard tests create a fixture server on an ephemeral localhost port.
- Install dependencies with `npm install` if `node_modules` is absent.
- Browser evidence destination: `output/playwright/knowledge-review-center/inline-review-ui/`.

## Done (with evidence)

- [x] Safe view-only Markdown fields on existing preview responses — commit `03b6a549`; focused `markdownPreview` + `server` suite: 51 passing.
- [x] Queue rows project immutable lifecycle action eligibility without body prefetch — commit `6b219b17`; reader + lifecycle suite: 23 passing.
- [x] Pure action/content presentation helpers, with Draft-only Promote and feedback-only-if-authorized gates — commits `6210132a`, `a4e82f3d`; 20 focused tests passing.
- [x] Keyed inline preview/rationale controller state with digest-mismatch retry recovery — commits `2e842551`, `d927c9f7`; 57 focused controller/binding/lifecycle/promotion tests passing.
- [x] First rendering pass: no Review & feedback tab, six labelled Review Center cells, no Open, projected eligibility only — commits `0d7a3c16`, `8d2d98db`; 69 focused renderer/controller/startup tests passing.
- [x] Static server now serves the new `reviewCenterPresentation.js` module — uncommitted before this handoff commit; this is runtime asset registration only, not a workflow change.

## Remaining (ordered)

1. Read this handoff and revise the implementation plan/spec to reflect the user rejections before changing production UI further.
2. Rework Inventory artifact-detail rendering/controller so Promote, Request changes, and Reject consume the inline comment and retain the current backend request/transition contracts **without opening the existing second confirmation modal**. Remove Record feedback from the Inventory modal.
3. Rework Review Center expanded content for staging proposals to surface Candidate publication and Bounded source proposal JSON, each with relative local path. Render Markdown previews for `.md` artifacts.
4. Remove Review Center Feedback and Open controls while retaining required applicable candidate actions (Approve, Request changes, Reject) and backend semantics.
5. Complete responsive styling and tests; capture and inspect desktop/tablet/mobile dark/light browser evidence.
6. Run per-task review, whole-branch review, `git diff --check`, focused browser suite, and full `npm test` before merging to the user’s branch.

## Deviations

- The original implementation plan required inline rationale to prefill the existing confirmation dialog. The user rejected the second modal for Inventory actions. Replace the client interaction only; preserve backend transition workflow and request contracts.
- The original design retained Feedback in both Inventory and Review Center. The user rejected Inventory Record feedback and Review Center Feedback. Remove those UI controls without deleting or changing backend feedback behavior.
- Task 6 encountered two test/runtime prerequisites:
  - The static server needed `reviewCenterPresentation.js` whitelisted; the minimal registration change is included in the paused work.
  - Markdown preview needs a `markdown-preview` class for the planned CSS/test hook; the one-line class addition is present but unreviewed in the paused work.

## Awaiting human confirmation

- None. The user supplied the replacement requirements above and requested a new session.

## Gotchas & landmines

- `reviewCenterPresentation.js` must remain in `STATIC_ASSETS` or the dashboard stays on “Opening the knowledge inventory…” because its browser import returns 404.
- Queue rows must never infer action eligibility from display status. Use Task 2’s projected `available_actions` and `feedback_allowed` only.
- A preview response with a changed digest must clear the old rationale but leave a retryable stale/error state; do not mix content from one digest with actions from another.
- Existing `api.preview()` emits an existing preview trace. Do not prefetch every Review Center row.
- The test setup can take longer than the old five-second `openProduction` readiness wait; Task 6 contains an uncommitted test-only stabilization to 30 seconds.
- The full `npm test` baseline was started before Task 1 but its complete final result was not captured in this session. Treat final full-suite verification as required.

## Next command to run

~~~bash
git status --short && sed -n '1,260p' docs/handoffs/2026-08-10-knowledge-dashboard-inline-review-ui-paused.md
~~~
