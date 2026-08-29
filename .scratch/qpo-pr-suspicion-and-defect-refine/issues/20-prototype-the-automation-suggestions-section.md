# Prototype the Automation suggestions section

Type: prototype
Status: resolved
Blocked by: 13, 14, 15

## Question

[How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md) locked heading and empty-state. [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md) locked [[Unit-coverage suggestion]] columns. [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md) locked [[E2e-coverage suggestion]] columns, skip cell, and 1:1 Library → `selected_cases` intent.

Produce a cheap filled markdown stub of `## Automation suggestions` (both `###` tables) against **BCIN-9016** generator-visible GitHub — at least PR-1655 Library-Report `authoring` vs `consumption` as separate rows, filter vs selector as separate transitions (spine split, not PR-1655 `state_transition`), stamp `oracle` + `sentinel` not a format-only stand-in, one skip row if GitHub named a non-Library coordinate (or an explicit non-example), and a unit half that follows ticket 14. Operator reacts to the concrete bytes. Do not implement QPO. Do not repair the live BCIN-9016 plan. Do not prototype [[Change-impact findings]] (that is [Prototype the Change-impact findings section](18-prototype-the-change-impact-findings-section.md)). Consume fail-closed stays [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md).

## Answer

Operator approved the stub at [20-automation-suggestions-bcin-9016.md](../prototypes/20-automation-suggestions-bcin-9016.md) as the `## Automation suggestions` look on `simplified`. Contract remains [How is the Automation section distinct from EndToEnd?](13-how-is-the-automation-section-distinct-from-endtoend.md), [What unit-coverage suggestions must the planner emit?](14-what-unit-coverage-suggestions-must-the-planner-emit.md), [What e2e-coverage suggestions must the planner emit?](15-what-e2e-coverage-suggestions-must-the-planner-emit.md). Consume fail-closed stays [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md). Implementers copy this shape; do not repair the live BCIN-9016 plan; do not treat the stub as QPO output.

**Table look (Q1).** Two always-present `###` tables after Journey Synthesis Table: seven-column unit, then nine-column e2e. Exact consume headers. Em-dash `—` for empty cells. No `* <P#>`, no `id` / `spec_path` / GUIDs / bind keys / priority. Empty-state sentences stay the ticket-13 text when a half has zero rows; this stub is the non-empty fill.

**E2e filled set (Q2).** First-open `authoring` and `consumption` as separate rows (`change_id` merged `PR-13466; PR-1655`); pause `authoring`; filter vs selector as **consumption** incremental transitions (spine split, not PR-1655 `state_transition`, not a mode×transition cross-product); PR-1663 unescape as its own consumption first-open (differing `oracle`); PR-13466 `iServer` skip. Not table rows: page-by, manipulation, omitted-field store drop, authoring×filter, PR-16537, PR 1676, BIWeb skip, empty state.

**Unit filled set (Q3).** PR-13466 `SaveToFullJSON` + `hSaveToPartialJSON` (CIF iServer OOS does not waive); PR-1655 `renderDefaultFooter` + `updateDossierBulk` + types-only `function: —`; PR-1663 `renderDefaultFooter`. Representative grain, not every hunk symbol. Omitted from the stub: `selectExecutionTime`, `updateExecutionTime`, `types/types.ts`.

**fixture_role (Q4).** Named roles `normal-grid` / `filter-grid` / `selector-grid`. Pause shares `normal-grid`. Not `RPT_LIB_*`, not GUIDs, not `—` on these Library rows. Bind-map / Automation-environment IDs stay a `qa-wdio-author` bind halt.

**oracle / sentinel (Q5).** Stamp cells are `executionTime / L LTS` plus a sentinel that cannot be buried in `oracle` (`executionTime 0 keeps rowsColsStatus`; `pause returns before timestamp branch`; `partial JSON still carries executionTime`). PR-1663 oracle is `unescaped {{time}}`. Not “formatted date and time.”

**Skip polarity (operator confirm).** `skip: —` means **will author** (not skipped): Library row, 1:1 `selected_cases`. A **non-empty** `skip` cell means **is skipped**: not `selected_cases`; one [[Automation plan]] Skips bullet. Do not read `—` as “skip this row.”

Placement stays v5 boilerplate: last `##` after Journey Synthesis Table. `qa-browser-test` does not read this section. `qa-wdio-author` consumes Library `skip: —` rows only.

## Comments

- 2026-08-28: [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md) resolved. Consume will 1:1 Library `skip: —` rows and copy each skip row as one [[Automation plan]] Skips bullet. Prototype the QPO tables so those rows are copyable (nine e2e columns; skip reason names the coordinate; no GUIDs in `fixture_role`). Consume fail-closed is no longer open.
- 2026-08-28: claimed for frontier prototype (wayfinder session continuing `docs/handoffs/2026-08-28-qpo-pr-suspicion-and-defect-refine.md`). Artifact: `.scratch/qpo-pr-suspicion-and-defect-refine/prototypes/20-automation-suggestions-bcin-9016.md`. Do not implement QPO. Do not repair the live BCIN-9016 plan. [[Change-impact findings]] stay [Prototype the Change-impact findings section](18-prototype-the-change-impact-findings-section.md). Consume fail-closed stays [How does qa-wdio-author consume the Automation section?](16-how-does-qa-wdio-author-consume-the-automation-section.md).
- 2026-08-28: Round 1 stub presented. Operator **approve** of recommended Q1–Q5 (table look; e2e set including pause + PR-1663 unescape; representative unit set; named `fixture_role`; `executionTime / L LTS` tokens). Operator confirm: `skip: —` means will author, not skipped. Resolved.

