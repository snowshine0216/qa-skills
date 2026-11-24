# Phase 0 results: behavior models and property exploration (2026-11-23)

Plan: [../2026-11-23-qa-test-plan-run-formal-coverage.md](../2026-11-23-qa-test-plan-run-formal-coverage.md).
Raw artifacts (traces, logs, blind inputs) are in the main checkout's gitignored
`output/qa-formal-spike/2026-11-23/`, because the Jira excerpt names a customer.

## Tooling (D1)

- mise 2026.11.12 (brew). pstack `statechart` installed globally (`~/.claude/skills/statechart`). The first statechart run
  installed TLC and Java through mise. A toy model ran end to end: `chart.mmd` arrows are plain
  `sA --> sB: label` lines, which T1.1 can parse.
- Bombadil v0.8.0 aarch64-darwin binary, run from the scratchpad (not on PATH).

## T0.1: blind TLA+ backtest on BCIN-152. Kill criterion met.

**Setup.** A fresh subagent got only the Jira description plus the r1 plan's Context, Questions, Assumptions,
Scope and Risks. The cases were removed, and the r1 plan predates BCFR-6858. A grep confirmed that no
input mentions BCFR-6858, unsaved template changes, or the xf pattern. The subagent was told not to read
`knowledge/`, other plans, Jira or Confluence.

**Model** ([t01-model/](t01-model/)): 7 reader states, 23 arrows, 416 TLC states, no deadlock.

| Finding | Kind |
|---|---|
| INV_2 breaks: open → authoring → create DE → OK → back to consumption without saving shows an unsaved DE. The sources do not say what happens to unsaved changes on leaving authoring (r1 Q5 open). | requirement gap |
| Jira puts grid DE creation in consumption (unsaved, reverts on re-execute); the owner corrections say authoring with data retrieval only. With the Jira reading, INV_1 breaks in 2 steps. | requirement conflict |
| Undo and pause/resume behavior are not in the sources at all. | open question |
| Able to fail: removing the standalone-object guard on Link breaks INV_4 in 3 steps. | check works |

**Kill criterion.** The target arrow (*unsaved template edit → execute → create DE*, the BCFR-6858 path) is
**not in the model**. The model has no template-edit action. Adding or removing attributes is an existing
report-editor capability, so the feature's sources never mention it, and a model built from those sources
alone cannot reach that state. Per the plan, Phase 1 stops.

**Side signal: arrow coverage of the r1 case list** (judged from case titles only; steps not read):

| Arrows | r1 cases |
|---|---|
| open, switch to authoring, create/edit DE, OK, delete/clear/link, save, pause, close with unsaved changes | covered (TC-01/02/09/13/15/21/22/31/33/34/35) |
| close or leave consumption from a clean state | trivial, no case needed |
| pause **with an unsaved DE change**; resume into an unsaved state; leave authoring with an unsaved DE; re-execute in consumption to revert; return to authoring with an unsaved DE; undo | **not covered** (9 arrows) |

The uncovered cluster is *unsaved working-instance state crossing an execution or retrieval boundary*. That is
the BCFR-6858 bug family, but not the exact escape arrow. A feature model surfaced it from the feature
sources alone. This is a weaker claim than the kill criterion asked for, so it is recorded here and not used
to override the criterion.

**Lesson.** The escape lives in host-product state (the report working instance) that feature requirements do
not describe. If modeling continues, it needs a shared **base model of the working instance** (template edit,
execute, pause/resume, undo, save, close) that feature models build on. This session cannot backtest that
fairly, because the escape is already known here. A fair test needs a different past escape and a modeler
who has not seen it.

## T0.2: Bombadil on Library. Mechanics pass; value unproven.

Target: env `tec-l-1183620`, Tutorial project, a REST copy of `RPT_ProductSalesReport` (`RPT_BOMBADIL_SPIKE_20261123`,
`53005F18DD405C6586933FAE9CEABB86`) in `QA_LANE_1`'s My Reports. The account gate passed (no bypass privileges).
Spec: [t02-bombadil/spec.ts](t02-bombadil/spec.ts).

| Question | Result |
|---|---|
| Credentials in traces | **Custom-action arguments leak**: a canary password appeared 115× in the console log and the decoded trace. A handler that reads the secret from module scope logs nothing. Final approach: log in before Bombadil attaches (`cdp-login.mjs`, `test-external`), so the spec holds no secret. Scan of 35 kept files and decoded traces: **0 hits**. |
| Managed browser on Library | Stalls: the report takes 34–57 s to load and Bombadil stops after 60 s with no event (not configurable). `test-external` with a pre-logged-in Chrome works. |
| JS coverage instrumentation | `files` instrumentation of the Library bundles stalls the driver. `--instrument-javascript inline` works. |
| Pacing | Bombadil clicks every ~33 ms. It needs busy-gating; antd's always-present `ant-spin-nested-loading` fooled the first busy check (7 of 8 minutes spent waiting, 6,531 spec-caused violations). `waitOnce` cannot wait twice in a row, so a separate busy wait is needed. |
| Boundary | All 6,348 states of the final run stayed on the copy's URL. |
| Destructive effects | Inventory diff: nothing created or deleted; the copy was never saved. The first smoke run clicked **Add to Library** and **Add to Favorites** before those were blocked. |
| Exploration reach (final 10-min run) | ~3,600 non-wait actions in the report editor: objects, page-by, undo/redo, re-prompt, Report Properties tabs, the drill map editor. |
| Violations (final run) | **1 user-visible event**: "Notification: An unknown error has occurred" with `Invariant Violation: Expected drag drop context` (dialog stayed open, so 2,810 state violations), plus React error #188. JS-level only: 32 console errors, 4 uncaught exceptions, 8 unhandled rejections. |
| Reproduction gate | `--reproduce` ×3, each in a fresh Chrome with a fresh login: **diverged 3/3**. `shrink` has no external-browser mode. A human-paced replay shows the trigger was a click on Report Limits ⊕ about 50 ms after *Edit Drill Map*, while that modal mounted: a timing race. **Not a defect candidate**; it stays a lead. Owner decision 2026-11-24: not sent to developers. |

**Kill criterion.** The boundary held. After one round of fixes, the violations come from one real
user-visible dialog plus JS-console events, not spec noise, so the criterion is not met. But the run produced
**no reproducible finding**, and getting there took app-specific tuning (login, busy detection, blocklist,
instrumentation mode).

## T0.3: ADR drafts

- [ADR 0056](../../adr/0056-feature-behavior-models-not-adopted.md): feature behavior models (TLA+) and Lean, proposed as not adopted for now.
- [ADR 0057](../../adr/0057-property-exploration-lane-pending.md): Bombadil property lane, proposed and pending a value measurement.

## Leftovers

- `RPT_BOMBADIL_SPIKE_20261123` stays in `QA_LANE_1`'s My Reports for any rerun; it is also in that account's Library and Favorites.
- mise, the JDK it installed, and `~/.claude/skills/statechart` stay installed.
