## Coverage Draft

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
