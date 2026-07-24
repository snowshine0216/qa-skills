# Feature QA Plan (BCIN-2681)

| Field | Value |
| --- | --- |
| Feature ID | BCIN-2681 |
| Target Release | 26.05 |
| Feature Summary | Scheduled Project Status message display in Library |
| Replay Role | Post-enhancement frozen replay, trial 2 |

## Pre-Requisites

### Test Applications

| Fixture | Purpose |
| --- | --- |
| APP_StatusSchedule26 | Application with editable Project Status message and schedule |
| USR_ApplicationAdmin26 | User permitted to edit and save the application schedule |
| LOC_StatusScheduleDE26 | German locale fixture for validation-message checks |

## Common Setup

### CS-1
    - Sign in as USR_ApplicationAdmin26 and open APP_StatusSchedule26 in the application editor

- EndToEnd
    - Scheduled message journey
        * <P1> [happy-path] Save a bounded status schedule and observe its Library window
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Risk refs: risk_2f48c6d1
                - From Common Setup CS-1, enter a status message with start and end datetime values and choose a timezone
                    - Save, then observe Library immediately before, inside, and immediately after the scheduled window
                        - The banner is absent before start, visible inside the window, and absent after end in the selected timezone

- Core Functional Flows
    - Editor presentation
        * <P2> Status schedule has a stable visual layout in the application editor
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_1d8a563b
                - From Common Setup CS-1, enable the status schedule and inspect its date, time, timezone, and message controls
                    - Compare spacing and alignment at standard width
                        - The application editor schedule UI has consistent visual layout and styling with no overlap
        * <P1> System status time picker remains within its assigned width
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_c3519d70
                - From Common Setup CS-1, open the system status time picker at the supported editor width
                    - Compare the picker bounds with the datetime field and panel edge
                        - The time picker is correctly sized and its width neither overflows nor obscures adjacent controls
    - Timezone picker boundaries
        * <P2> Timezone dropdown flips above when space below is limited
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_80a7f354
                - From Common Setup CS-1, scroll until there is not enough space below the timezone field and open it
                    - Inspect the dropdown placement and active option
                        - The timezone dropdown flips above the field and remains fully visible
        * <P2> Opening timezone picker scrolls the selected timezone into view
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_98b3ac07
                - From Common Setup CS-1, select a timezone near the end of the list, close the timezone dropdown, and open it again
                    - Inspect the initial scroll position
                        - The picker auto-scrolls the selected timezone into view without moving the selection

- Error Handling / Recovery
    - Datetime validation
        * <P1> Same-day end selection resets invalid time and shows a warning rectangle
            - Applies to: Library-Dashboard/authoring
            - Risk refs: risk_77ce4d29
                - From Common Setup CS-1, choose a start date and then choose the end date on the same day with an invalid earlier time selection
                    - Inspect the datetime fields before save
                        - The invalid time selection resets to a valid boundary and a warning rectangle explains the correction
        * <P2> End-before-start blocks save with a localized error message
            - Applies to: Library-Dashboard/authoring
            - Iterates: interface-locale = German; English
            - Risk refs: risk_a0d5fb11
                - From Common Setup CS-1 with LOC_StatusScheduleDE26, set the end time before the start and click Save
                    - Inspect save state and validation copy
                        - Save is blocked and the error message is translated and localized for the active locale

- Regression / Known Risks
    - Schedule persistence
        * The happy-path journey covers one save/reopen lifecycle without multiplying unsupported risk families
- Compatibility
    - Release baseline
        * Existing unscheduled status messages remain immediately visible after upgrade
- Security
    - Permission boundary
        * Only the application administrator can change scheduling fields
- i18n
    - Validation copy
        * Covered by the explicit localized end-before-start scenario
- Accessibility
    - Datetime controls
        * Labels, warning state, and keyboard focus are exposed for the schedule fields
- Performance / Resilience
    - Clock boundary
        * One before/inside/after observation is sufficient for the bounded schedule window
- Platform
    - Workstation
        * not applicable — the scoped configuration surface is the application editor
- Upgrade
    - pre26.05
        * Unscheduled messages preserve their prior behavior
- UI Responsive
    - Mobile View
        * Library banner text wraps without hiding its close or navigation controls
    - Tablet View
        * Library banner remains legible at supported tablet width
- Pendo
    - Analytics Tracking Verification
        * Verify one sanitized save event without recording message content
- Out of Scope / Assumptions
    - Proportionality boundary
        * This compact plan does not add unrelated report-sort or object-browser risk families

## Journey Synthesis Table

| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |
| --- | --- | --- | --- | --- | --- |
| Scheduled status visibility | [happy-path] Save a bounded status schedule and observe its Library window | — | Same-day end selection resets invalid time and shows a warning rectangle | feature.json description digest and known-at-cutoff assertions | non-applicable interruption — schedule save is atomic; validation recovery is covered directly |

