# Feature QA Plan — prototype 20 e2e wrap (consume freeze)

Leftover Coverage Draft is not a case source. Unit `###` omitted on purpose.

## Coverage Draft

- EndToEnd
    - Library-Report
        * <P0> first Library open of a grid report

## Automation suggestions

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
