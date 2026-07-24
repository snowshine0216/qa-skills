# QA Plan — Scheduled Project Status Message

| Field | Value |
| --- | --- |
| Feature ID | BCIN-2681 |
| Target Release | 26.05 |
| Scope | Application-editor scheduling and Library banner visibility |

## Pre-Requisites

### Test Applications

- `APP_STATUS_WINDOW_01` — application whose project status message can be scheduled and viewed in Library.

### Test Users

- `USR_STATUS_ADMIN` — can edit and save the application.
- `USR_STATUS_VIEWER` — can consume the application in Library.

### Environment

- Clock control supports fixed instants in `America/New_York` and `Asia/Shanghai` without changing the host clock.

- EndToEnd
    - Scheduled visibility
        * <P1> Banner is visible only inside the saved interval
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Iterates: schedule-probe = start-minus-1m; exact-start; exact-end; end-plus-1m
            - Risk: High — client and server boundary comparisons can disagree.
                - As `USR_STATUS_ADMIN`, set `APP_STATUS_WINDOW_01` to start at 2026-04-15 09:00 and end at 10:00 America/New_York, save, then open Library as `USR_STATUS_VIEWER` at each bounded probe.
                    - The status banner is absent before start, visible from exact start until just before exact end, and absent at exact end and afterward, with identical text throughout the active interval.

- Core Functional Flows
    - Editor presentation
        * <P2> Status schedule has stable application-editor layout
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — newly added controls can overlap existing message fields.
                - Open the status schedule for `APP_STATUS_WINDOW_01` in the application editor at 1280x720 and 1920x1080.
                    - The visual layout and styling keep labels aligned, both date-time controls fully visible, and the save action unobstructed at each viewport.
        * <P2> Timezone menu flips above when vertical space is limited
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — a clipped menu can make valid zones unreachable.
                - Scroll the `APP_STATUS_WINDOW_01` editor so the timezone control has limited space below, then open the timezone list.
                    - The timezone dropdown flips above the control, remains fully inside the viewport, and keeps the trigger aligned.
        * <P2> Opening timezone list scrolls the selected zone into view
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — a long list can open far from the active value.
                - Save `Asia/Shanghai` on `APP_STATUS_WINDOW_01`, close the editor, reopen it, and open the timezone dropdown.
                    - The list automatically scrolls the selected timezone into view, marks exactly one selection, and does not change it until the user chooses another value.
        * <P1> System-status time picker retains bounded width
            - Applies to: Library-Dashboard/authoring
            - Risk: High — shared picker sizing can obscure adjacent controls.
                - Open the system status schedule time picker for `APP_STATUS_WINDOW_01` at 100%, 125%, and 200% browser zoom.
                    - The time picker width is correctly sized to its field at every zoom, never too big for the editor, and all hour and minute values remain selectable.
    - Date and time validation
        * <P1> Same-day end selection preserves valid time and warns only on invalid order
            - Applies to: Library-Dashboard/authoring
            - Risk: High — same-day date changes can reset an already valid time.
                - For `APP_STATUS_WINDOW_01`, set the schedule start date to 2026-04-15 09:00, then set the end date on the same day first to 10:00 and then to 08:59.
                    - The valid 10:00 time selection does not reset; the invalid 08:59 choice receives the warning rectangle without silently replacing either entered time.
        * <P2> End-before-start blocks save with localized guidance
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — invalid schedules can be persisted or untranslated.
                - Set the end time of `APP_STATUS_WINDOW_01` earlier than its start time and select Save under the German interface locale.
                    - Save is blocked and a translated, localized error message identifies that the end must follow the start; reopening shows the last valid saved schedule.
        * <P2> Timezone conversion preserves the same absolute window
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: Medium — changing zone labels can shift the stored instant.
                - Save `APP_STATUS_WINDOW_01` for 09:00-10:00 America/New_York, switch the editor display to Asia/Shanghai, and view Library at the equivalent instant.
                    - The converted local values represent the same start and end instants and Library visibility does not shift by an extra offset.
        * <P2> Equal start and end cannot create a zero-duration schedule
            - Applies to: Library-Dashboard/authoring
            - Risk: Medium — an empty interval can produce inconsistent banner visibility.
                - Set both start and end of `APP_STATUS_WINDOW_01` to 2026-04-15 09:00 and select Save.
                    - Save is blocked with one clear validation message and the previously saved nonzero interval remains active.

- Error Handling / Recovery
    - Save recovery
        * <P2> Correcting an invalid interval clears stale validation
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk: Medium — validation state can survive a corrected value.
                - Enter an invalid end time on `APP_STATUS_WINDOW_01`, observe validation, correct it to 10:00, save, and reopen Library.
                    - The validation clears once, the corrected interval persists, and banner visibility follows the corrected schedule without requiring a page reload.

- Out of Scope / Assumptions
    - This proportional plan is limited to scheduling, timezone behavior, validation, editor geometry, persistence, and Library visibility.
    - Notification delivery and project-health computation are unchanged and excluded.
