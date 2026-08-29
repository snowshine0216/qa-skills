# Stage 7 eyeball — Derived Automation suggestions vs approved stub

Captured 2026-08-29 this turn from `wayfinder/qpo-pr-suspicion-and-defect-refine-s7` by rendering a BCIN-9016-**shaped** fixture (prototype 20 unit + e2e rows) through `renderAutomationSuggestions` / `insertAutomationSuggestionsSection` into a small plan shell that already has Coverage Draft, Source Traceability Audit, Change-impact findings, and Journey Synthesis Table.

This is fixture render, **not** a live BCIN-9016 repair. Do not copy into `output/qa-plan-orchestrator/BCIN-9016/`.

## What good looks like

- Placement **after** Journey Synthesis Table (CIF stays before JST).
- Unit table then e2e table.
- Library rows have `skip: —` (will author).
- iServer skip names the coordinate.
- `fixture_role` is `normal-grid` / `filter-grid` / `selector-grid`.
- Stamp oracle tokens `executionTime / L LTS`.
- No GUIDs, no `* <P#>` under Automation suggestions.

## Rendered plan shell

Feature QA Plan (BCIN-9016-shaped fixture)

## Coverage Draft
- EndToEnd
    - Library report footer
        * <P1> First Library open of a grid report shows Last Updated in the existing bottom bar
            - Follow CS-1 on the normal grid report.
                - Last Updated is locale L LTS beside row and column counts.

## Source Traceability Audit

| source_family | disposition |
| --- | --- |
| github | used |

## Change-impact findings

| change_id | kind | subject | mint | state | status | covers | reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| PR-13466 | named-coordinate-drop | iServer | surfaces | merged | oos | iServer document-instance JSON last-update emission is out of scope | unsupported-execution-unit |

## Journey Synthesis Table

| journey_name | happy_path_chain |
| --- | --- |
| Library last-updated | First Library open of a grid report shows Last Updated in the existing bottom bar |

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
