# Feature QA Plan — BCED-5250 excerpt (no privilege-hide)

In-scope surfaces are Library Home item-info and Folder Browsing item-info.

## Coverage Draft

- EndToEnd
    - Library Home item-info
        * <P0> Save a Library Home description without opening Authoring
            - From CS-2, on report-no-description choose Add description
        * <P0> Edit a Library Home description on report-with-description
    - Folder Browsing item-info
        * <P0> Save a Folder Browsing description and refresh the Description column
        * <P0> Edit description and Description column refresh

## Automation suggestions

### E2e-coverage suggestions

| change_id | surface | mode | transition | oracle | sentinel | fixture_role | skip | state |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PR-9122 | Library-Report | consumption | keep report SQL View coverage | SQL View result | SQL View rows persist | SQL View report | — | merged |
