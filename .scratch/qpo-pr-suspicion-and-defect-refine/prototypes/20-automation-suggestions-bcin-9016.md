# PROTOTYPE — Automation suggestions (BCIN-9016)

Throwaway. Not a live plan. Not QPO output. Do not copy into `output/qa-plan-orchestrator/BCIN-9016/`. Do not implement from this file.

Approved 2026-08-28 as the `## Automation suggestions` look ([Prototype the Automation suggestions section](../issues/20-prototype-the-automation-suggestions-section.md)). Implementers copy this shape. Contract remains [How is the Automation section distinct from EndToEnd?](../issues/13-how-is-the-automation-section-distinct-from-endtoend.md), [What unit-coverage suggestions must the planner emit?](../issues/14-what-unit-coverage-suggestions-must-the-planner-emit.md), [What e2e-coverage suggestions must the planner emit?](../issues/15-what-e2e-coverage-suggestions-must-the-planner-emit.md). Consume fail-closed stays [How does qa-wdio-author consume the Automation section?](../issues/16-how-does-qa-wdio-author-consume-the-automation-section.md).

**`skip: —` means will author (not skipped).** Consume 1:1 those Library rows into `selected_cases`. A non-empty `skip` cell is the skip (Automation-plan Skips bullet; not `selected_cases`). Do not read `—` as “skip this row.”

GitHub rows are the 2026-08-18 capture (`github_traceability_BCIN-9016.md`: PR-13466, PR-16537, PR-1655, PR-1663 — all `merged`). PR 1676 is absent. Every generator-visible row is merged (`state: merged` on both tables; no `open`).

**Filled on purpose (ticket 20):**
- Unit half follows ticket 14 (implementation-source, zero unit-test paths, GitHub-grounded `cases` / `sentinel`).
- PR-1655 `Library-Report` `authoring` vs `consumption` as separate first-open rows.
- Filter vs selector as separate **transitions** (spine implication, not PR-1655 `state_transition`).
- Stamp `oracle` + `sentinel` are `executionTime / L LTS` tokens, not a format-only stand-in.
- One skip row: PR-13466 `iServer` (GitHub-named, not Library-authorable).

**Explicit non-examples (not table rows):**
- Page-by / manipulation / omitted-field store drop — not this stub’s e2e set (not a transition cross-product).
- Filter × authoring and selector × authoring — mode split is first-open only; incremental stays consumption.
- PR-16537 (`.fdb` string catalog) — no unit row, no Library e2e row (`changed_condition` / `state_transition` / `boundary` are `—`).
- PR 1676 — not in this capture; do not invent it.
- BIWeb skip — GitHub named no BIWeb client PR; spine parity is not a skip mint.
- Empty-state sentences (`No unit-coverage suggestions` / `No e2e-coverage suggestions`) — not shown.
- `## Change-impact findings`, `* <P#>`, `id` / `spec_path` / GUIDs / bind-map keys / Automation-environment ids / P0/P1.

Neighbor headings are truncated v5 boilerplate so placement is visible: last `##` after Journey Synthesis Table. Suggestion rows are tables, never Coverage Draft leaves. `qa-browser-test` does not read this section. `qa-wdio-author` consumes Library `skip: —` rows 1:1.

**Consume freeze preview** (not plan bytes; ticket 16). Table order of Library rows → `selected_cases`. Skip → one [[Automation plan]] Skips bullet.

```
Library-Report [authoring]: first Library open of a grid report. Oracle: executionTime / L LTS. Sentinel: executionTime 0 keeps rowsColsStatus.
Library-Report [consumption]: first Library open of a grid report. Oracle: executionTime / L LTS. Sentinel: executionTime 0 keeps rowsColsStatus.
Library-Report [authoring]: pause the grid. Oracle: executionTime / L LTS. Sentinel: pause returns before timestamp branch.
Library-Report [consumption]: change a report filter after first open. Oracle: executionTime / L LTS. Sentinel: partial JSON still carries executionTime.
Library-Report [consumption]: change a selector after first open. Oracle: executionTime / L LTS. Sentinel: partial JSON still carries executionTime.
Library-Report [consumption]: first Library open of a grid report. Oracle: unescaped {{time}}. Sentinel: no HTML-escape artifacts in visible time.
```

Skip bullet: `` `PR-13466` `iServer`: iServer is not Library; qa-wdio-author authors Library WDIO only ``

`objects`: `["normal-grid"]` / `["filter-grid"]` / `["selector-grid"]` from `fixture_role`. Planner still mints `id` / `spec_path`.

---

## Journey Synthesis Table

_(omitted — not this prototype)_

## Automation suggestions

### Unit-coverage suggestions

| change_id | repo | path | function | cases | sentinel | state |
| --- | --- | --- | --- | --- | --- | --- |
| PR-13466 | mstr-kiai/server | COM/SourceCode/DSSDocumentInstance/CDSSDocumentInstanceJSON.cpp | SaveToFullJSON | full JSON emits executionTime | hSaveExecutionTime on SaveToFullJSON | merged |
| PR-13466 | mstr-kiai/server | COM/SourceCode/DSSDocumentInstance/CDSSDocumentInstanceJSON.cpp | hSaveToPartialJSON | partial JSON emits executionTime | hSaveExecutionTime on hSaveToPartialJSON | merged |
| PR-1655 | mstr-modules/react-report-editor | production/src/components/report-footer/report-footer.tsx | renderDefaultFooter | truthy executionTime formats L LTS; pause returns before timestamp branch | executionTime 0 keeps rowsColsStatus | merged |
| PR-1655 | mstr-modules/react-report-editor | production/src/store/doc-view-slice/doc-view-slice.ts | updateDossierBulk | copies dossierData.executionTime; omitted field dispatches undefined | omitted executionTime drops stamp | merged |
| PR-1655 | mstr-modules/react-report-editor | production/src/store/types.ts | — | optional executionTime on DocViewDefinition | executionTime 0 keeps rowsColsStatus | merged |
| PR-1663 | mstr-modules/react-report-editor | production/src/components/report-footer/report-footer.tsx | renderDefaultFooter | interpolation.escapeValue false for rowsColsStatusWithTime | no HTML-escape artifacts in visible time | merged |

### E2e-coverage suggestions

| change_id | surface | mode | transition | oracle | sentinel | fixture_role | skip | state |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PR-13466; PR-1655 | Library-Report | authoring | first Library open of a grid report | executionTime / L LTS | executionTime 0 keeps rowsColsStatus | normal-grid | — | merged |
| PR-13466; PR-1655 | Library-Report | consumption | first Library open of a grid report | executionTime / L LTS | executionTime 0 keeps rowsColsStatus | normal-grid | — | merged |
| PR-1655 | Library-Report | authoring | pause the grid | executionTime / L LTS | pause returns before timestamp branch | normal-grid | — | merged |
| PR-13466; PR-1655 | Library-Report | consumption | change a report filter after first open | executionTime / L LTS | partial JSON still carries executionTime | filter-grid | — | merged |
| PR-13466; PR-1655 | Library-Report | consumption | change a selector after first open | executionTime / L LTS | partial JSON still carries executionTime | selector-grid | — | merged |
| PR-1663 | Library-Report | consumption | first Library open of a grid report | unescaped {{time}} | no HTML-escape artifacts in visible time | normal-grid | — | merged |
| PR-13466 | iServer | — | — | — | — | — | iServer is not Library; qa-wdio-author authors Library WDIO only | merged |
