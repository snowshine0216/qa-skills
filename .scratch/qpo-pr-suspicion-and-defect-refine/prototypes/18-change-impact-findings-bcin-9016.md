# PROTOTYPE — Change-impact findings (BCIN-9016)

Throwaway. Not a live plan. Not QPO output. Do not copy into `output/qa-plan-orchestrator/BCIN-9016/`. Do not implement from this file.

Approved 2026-08-28 as the `## Change-impact findings` look ([Prototype the Change-impact findings section](../issues/18-prototype-the-change-impact-findings-section.md)). Implementers copy this shape.

Question: does this look like the `qa_plan_final.md` vehicle [How does suspicion appear in qa_plan_final.md?](../issues/09-how-does-suspicion-appear-in-qa-plan-final.md) locked?

GitHub rows are the 2026-08-18 capture (`github_traceability_BCIN-9016.md`: PR-13466, PR-16537, PR-1655, PR-1663 — all `merged`). PR 1676 is absent. No `warn` row: every generator-visible row is merged (open-PR warn on the Feishu card is [How do open-PR warn Change-impact findings appear on the Phase 7 Feishu card?](../issues/19-how-do-open-pr-warn-findings-appear-on-the-feishu-card.md)).

**Filled on purpose (ticket 18):** PR-1655 named-coordinate editor vs consumption; pause unexercised-fallback; unbound `executionTime` / `L LTS` oracle; one justified `oos`.

**Explicit non-examples (not table rows):**
- Filter vs selector is **not** collapsed-transition. PR-1655 `state_transition` is the store-copy / omitted-field drop. Spine/ledger still owns distinct filter vs selector values.
- Live consumption lock is **not** a pointer target and **not** `oos`. Authoring is covered here by added leaves (the 2026-08-18 plan had `missing-cover` / `block` on `Library-Report/authoring`).
- Empty state (`No Change-impact findings minted`) is not shown.
- `## Automation suggestions` is not this prototype.

Neighbor headings are truncated v5 boilerplate so placement is visible: after Source Traceability Audit, before Journey Synthesis Table. Covering leaves live in Coverage Draft (`* <P#>`), not under the findings heading. `qa-browser-test` executes those leaves; it does not read the table.

---

## Coverage Draft

Excerpt only — layers and scenarios this prototype needs.

- EndToEnd
    - Library report footer
        * <P0> [happy-path] First Library open of a grid report shows Last Updated in the existing bottom bar
            - Applies to: Library-Report/consumption
            - Follow CS-1. Prefer a cache-cleared open of the normal grid report so this session is the first open of the report instance.
                - The existing bottom status bar shows row and column counts grouped with Last Updated on the right, with no extra application control.
                - Last Updated is a formatted date and time, not a raw string key, and not HTML-escaped punctuation.
        * <P0> [happy-path] First Library open of a grid report in authoring shows Last Updated in the existing bottom bar
            - Applies to: Library-Report/authoring
            - Follow CS-1 in `/edit`. Prefer a cache-cleared open of the normal grid report so this session is the first open of the report instance.
                - The existing bottom status bar shows row and column counts grouped with Last Updated on the right, with no extra application control.
                - Last Updated is `moment.unix(executionTime)` formatted as locale `L LTS`, not a raw string key, and not HTML-escaped punctuation.
        * <P1> [interruption] Pause a Library grid in authoring keeps the pause footer and hides Last Updated
            - Applies to: Library-Report/authoring
            - Follow CS-2 in `/edit`, then pause the grid.
                - The footer stays on the pre-existing pause footer and does not show Last Updated even though time was visible before pause.

- Core Functional Flows
    - Footer presence contract
        * <P1> Truthy Last Updated renders locale-formatted time beside row and column counts
            - Applies to: Library-Report/consumption
            - Follow CS-1 on the normal grid report when last-update time is present and non-zero.
                - The footer uses the translated Last Updated template with row count, column count, and a locale date-and-time, not the rows-and-columns-only string.

- Out of Scope / Assumptions
    - Surfaces not executed in this run
        * <P3> iServer document-instance JSON last-update emission is out of scope
            - unsupported-execution-unit: PR-13466 named iServer; this run has no iServer adapter.
                - This plan does not execute iServer serialization of `executionTime`.

## Coverage Lens Dispositions

_(omitted — not this prototype)_

## Source Traceability Audit

_(omitted — not this prototype)_

## Change-impact findings

| change_id | kind | subject | mint | state | status | covers | reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PR-1655 | named-coordinate-drop | Library-Report/authoring | surfaces | merged | covered | [happy-path] First Library open of a grid report in authoring shows Last Updated in the existing bottom bar; [interruption] Pause a Library grid in authoring keeps the pause footer and hides Last Updated | — |
| PR-1655 | named-coordinate-drop | Library-Report/consumption | surfaces | merged | covered | [happy-path] First Library open of a grid report shows Last Updated in the existing bottom bar | — |
| PR-1655 | unexercised-fallback | pause mode still returns before that branch | changed_condition | merged | covered | [interruption] Pause a Library grid in authoring keeps the pause footer and hides Last Updated | — |
| PR-1655 | unbound-oracle | executionTime / L LTS | regression_oracle | merged | block | [happy-path] First Library open of a grid report shows Last Updated in the existing bottom bar; [happy-path] First Library open of a grid report in authoring shows Last Updated in the existing bottom bar; Truthy Last Updated renders locale-formatted time beside row and column counts | stand-in-oracle |
| PR-13466 | named-coordinate-drop | iServer | surfaces | merged | oos | iServer document-instance JSON last-update emission is out of scope | unsupported-execution-unit |

## Journey Synthesis Table

_(omitted — not this prototype)_
