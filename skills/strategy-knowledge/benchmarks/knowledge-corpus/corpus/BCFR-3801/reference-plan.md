Feature QA Plan (BCFR-3801)

## Pre-Requisites

> No additional fixtures required — corpus reference scenarios use source-bounded setup descriptions.

- Functional
    - Load panel on demand
    * <P1> [O-001] The panel is calculated at this time and the dashboard display the correct result.
        - Exercise the behavior represented by `E2E > Open a dashboard with panel stacks, the in-canvas filters target the viz in the hidden panels [F] > make selections in the ICS > Check only current panel target is calculated, the targets in the hidden panels are not caclulated > Switch panel > The panel is calculated at this time and the dashboard display the correct result.` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-002] The viz targeted by this ICS is recalculated at this time, the panel display correct result.
        - Exercise the behavior represented by `E2E > Open a dashboard with panel stacks, the in-canvas filters target the viz in the hidden panels [F] > Switch the panels firstly, then back to the panel ICS located, make selections > Check only current panel target is calculated, the targets in the hidden panels are not caclulated > Switch panel > The viz targeted by this ICS is recalculated at this time, the panel display correct result.` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-003] DA/NDE
        - Exercise the behavior represented by `ACC > Dataset > DDA > DA/NDE` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-004] dynamic filter
        - Exercise the behavior represented by `ACC > Dataset > DDA > dynamic filter` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-005] Olap live dataset/MTDI dataset
        - Exercise the behavior represented by `ACC > Dataset > DDA > Olap live dataset/MTDI dataset` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-006] In-memory
        - Exercise the behavior represented by `ACC > Dataset > In-memory` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-007] in-memory
        - Exercise the behavior represented by `ACC > Dataset > Mosaic linked model > in-memory` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-008] dda
        - Exercise the behavior represented by `ACC > Dataset > Mosaic linked model > dda` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-009] need check whether has caches for switch panels
        - Exercise the behavior represented by `ACC > Cache > Library Authoring > manipulations cache > need check whether has caches for switch panels` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-010] switch panel check result
        - Exercise the behavior represented by `ACC > Cache > Library Consumption > Open dashboard hit caches > make selections on ICS trigger initial run > switch panel check result` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-011] switch panel to check results
        - Exercise the behavior represented by `ACC > Cache > Library Consumption > Open dashboard hit caches > switch panel triggered the initial run > Switch back to change ICS > switch panel to check results` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-012] need double check whether has triggered the background execution job
        - Exercise the behavior represented by `ACC > Cache > Library Consumption > interact with background execution > need double check whether has triggered the background execution job` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-013] Make sure no regression
        - Exercise the behavior represented by `ACC > Cache > Mobile > IOS > Make sure no regression` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-014] test by min
        - Exercise the behavior represented by `ACC > Cache > Mobile > IOS > test by min` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-015] basic cases
        - Exercise the behavior represented by `ACC > Cache > Mobile > Android > basic cases` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-016] normal grid
        - Exercise the behavior represented by `ACC > Target type > Different viz type > normal grid` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-017] Modern Grid
        - Exercise the behavior represented by `ACC > Target type > Different viz type > Modern Grid` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-018] Bar
        - Exercise the behavior represented by `ACC > Target type > Different viz type > Bar` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-019] choose one, such as Donut/MM KPI
        - Exercise the behavior represented by `ACC > Target type > Different viz type > Custom viz > choose one, such as Donut/MM KPI` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-020] only current panel would be calculated
        - Exercise the behavior represented by `ACC > Target type > Panel stacks > only current panel would be calculated` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-021] Dynamic text
        - Exercise the behavior represented by `ACC > Target type > Dynamic text` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-022] dynamic default selections
        - Exercise the behavior represented by `ACC > Target type > In-canvas filters > dynamic default selections` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-023] slice filter/metric limit
        - Exercise the behavior represented by `ACC > Target type > In-canvas filters > slice filter/metric limit` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-024] NA
        - Exercise the behavior represented by `ACC > ICS type > normal filter > NA` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-025] DA
        - Exercise the behavior represented by `ACC > ICS type > normal filter > DA` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-026] NDE
        - Exercise the behavior represented by `ACC > ICS type > normal filter > NDE` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-027] should disable load panel on demand
        - Exercise the behavior represented by `ACC > ICS type > Slice filter > should disable load panel on demand` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-028] should disable load panel on demand
        - Exercise the behavior represented by `ACC > ICS type > Metric limit > should disable load panel on demand` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-029] Parameter selector
        - Exercise the behavior represented by `ACC > ICS type > Parameter selector` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-030] Attribute/Metric selector
        - Exercise the behavior represented by `ACC > ICS type > Attribute/Metric selector` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-031] pay attention DDA case
        - Exercise the behavior represented by `ACC > ICS function > dynamic default selections > pay attention DDA case` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-032] unset the filter
        - Exercise the behavior represented by `ACC > ICS function > unset the filter` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-033] delete the filter
        - Exercise the behavior represented by `ACC > ICS function > delete the filter` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-034] targets are in the current/hidden panels
        - Exercise the behavior represented by `ACC > ICS and target location > ICS and targets are all in the same PS > targets are in the current/hidden panels` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-035] targets in current panel of PS2
        - Exercise the behavior represented by `ACC > ICS and target location > ICS in PS1, targets in PS2 > targets in current panel of PS2` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-036] targets in hidden panels of PS2
        - Exercise the behavior represented by `ACC > ICS and target location > ICS in PS1, targets in PS2 > targets in hidden panels of PS2` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-037] ICS in PS1, targets are in PS1 + PS2 + outside the PS
        - Exercise the behavior represented by `ACC > ICS and target location > ICS in PS1, targets are in PS1 + PS2 + outside the PS` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-038] outside PS
        - Exercise the behavior represented by `ACC > ICS and target location > ICS outside the panel stack > target > outside PS` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-039] in the current panel of PS
        - Exercise the behavior represented by `ACC > ICS and target location > ICS outside the panel stack > target > in the current panel of PS` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-040] in the hidden panel of PS
        - Exercise the behavior represented by `ACC > ICS and target location > ICS outside the panel stack > target > in the hidden panel of PS` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-041] target in current/hidden panels
        - Exercise the behavior represented by `ACC > ICS and target location > ICS outside the panel stack > target > Nested panel stack > located in current panel > target in current/hidden panels` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-042] target in current/hidden panels
        - Exercise the behavior represented by `ACC > ICS and target location > ICS outside the panel stack > target > Nested panel stack > located in hidden panel > target in current/hidden panels` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-043] Interact with dashboard on-demand settings
        - Exercise the behavior represented by `FUN > Interact with dashboard on-demand settings` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-044] undo/redo/refresh
        - Exercise the behavior represented by `FUN > undo/redo/refresh` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-045] authroing mode
        - Exercise the behavior represented by `FUN > Info Window > authroing mode` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-046] consumption mode
        - Exercise the behavior represented by `FUN > Info Window > consumption mode` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-047] grid
        - Exercise the behavior represented by `FUN > Info Window > trigger by > grid` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-048] text
        - Exercise the behavior represented by `FUN > Info Window > trigger by > text` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-049] Directly export the dashbaord
        - Exercise the behavior represented by `FUN > Export > Make selections in ICS > Directly export the dashbaord` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-050] export the hidden panel
        - Exercise the behavior represented by `FUN > Office plugin > export the hidden panel` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-051] native
        - Exercise the behavior represented by `FUN > Embedding > dashboard > native` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-052] iFrame
        - Exercise the behavior represented by `FUN > Embedding > dashboard > iFrame` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-053] panel stack
        - Exercise the behavior represented by `FUN > Embedding > panel stack` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-054] without panel navigation in advanced
        - Exercise the behavior represented by `Performance > QA would use S&P cases to test > make selections on the in-canvas filters > without panel navigation in advanced` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-055] With panel navigation in advanced
        - Exercise the behavior represented by `Performance > QA would use S&P cases to test > make selections on the in-canvas filters > With panel navigation in advanced` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-056] without panel navigation in advanced
        - Exercise the behavior represented by `Performance > QA would use S&P cases to test > Switch panels after make selections > without panel navigation in advanced` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-057] With panel navigation in advanced
        - Exercise the behavior represented by `Performance > QA would use S&P cases to test > Switch panels after make selections > With panel navigation in advanced` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-058] Compare the performance with registry off
        - Exercise the behavior represented by `Performance > QA would use S&P cases to test > Compare the performance with registry off` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-059] cover by the backend team
        - Exercise the behavior represented by `Stability > cover by the backend team` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-060] NA
        - Exercise the behavior represented by `Accessibility > NA` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-061] NA
        - Exercise the behavior represented by `i18N > NA` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-062] no new strings
        - Exercise the behavior represented by `i18N > no new strings` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-063] NA
        - Exercise the behavior represented by `Security > NA` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-064] Library Authoring [S]
        - Exercise the behavior represented by `Platform certification > Clients > Library Authoring [S]` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-065] Library consumption mode [S]
        - Exercise the behavior represented by `Platform certification > Clients > Library consumption mode [S]` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-066] BI Web
        - Exercise the behavior represented by `Platform certification > Clients > BI Web` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-067] Live mode
        - Exercise the behavior represented by `Platform certification > Clients > Windows Workstation > Live mode` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-068] Edge
        - Exercise the behavior represented by `Platform certification > Browser > Edge` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-069] Chrome
        - Exercise the behavior represented by `Platform certification > Browser > Chrome` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-070] Safari
        - Exercise the behavior represented by `Platform certification > Browser > Safari` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-071] Library app [S]
        - Exercise the behavior represented by `Platform certification > Mobile app > iOS App > Library app [S]` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-072] Library APP
        - Exercise the behavior represented by `Platform certification > Mobile app > Android > Library APP` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-073] old workstation + new iserver
        - Exercise the behavior represented by `Upgrade and Compatibility > old workstation + new iserver` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-074] new workstation + old iserver
        - Exercise the behavior represented by `Upgrade and Compatibility > new workstation + old iserver` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-075] old dashboard editor + new iserver
        - Exercise the behavior represented by `Upgrade and Compatibility > old dashboard editor + new iserver` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-076] Verify the basic sceanrio
        - Exercise the behavior represented by `Upgrade and Compatibility > Verify the basic sceanrio` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
    * <P1> [O-077] Registry off can take effect
        - Exercise the behavior represented by `Upgrade and Compatibility > Registry off can take effect` using the source-bounded setup
            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary
