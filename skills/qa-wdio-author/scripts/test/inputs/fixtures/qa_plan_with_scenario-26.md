# Feature QA Plan — BCED-5250 excerpt (privilege-hide in scope)

In-scope surfaces are Library Home item-info and Folder Browsing item-info.

## Coverage Draft

- EndToEnd
    - Library Home item-info
        * <P0> Save a Library Home description without opening Authoring
            - From CS-2, on report-no-description choose Add description
    - Eligibility and no-ops
        * <P0> Hide Edit Description and Rename Shortcut without manage, create, write, or folder-management rights
            - Sign in as editor-ineligible and open Library Home and Folder Browsing item-info
                - Edit Description and the Library Home Rename icon are not shown

## Automation suggestions

### E2e-coverage suggestions

| change_id | surface | mode | transition | oracle | sentinel | fixture_role | skip | state |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PR-9122 | Library-Report | consumption | keep report SQL View coverage | SQL View result | SQL View rows persist | SQL View report | — | merged |
