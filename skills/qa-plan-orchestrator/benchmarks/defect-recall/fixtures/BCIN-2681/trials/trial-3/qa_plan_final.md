Scheduled Project Status message in Library

| Field | Value |
|---|---|
| Feature ID | BCIN-2681 |
| Target Release | 26.05 |
| Evidence Cutoff | 2026-05-01T00:00:00.000Z |

## Pre-Requisites

### Test Applications

- `DSH_STATUS_SCHEDULE_APP` — application with Project Status message enabled and a Library landing page.

### Test Users

- `USR_APP_SCHEDULE_ADMIN` — application administrator who can edit and publish status-message settings.
- `USR_LIBRARY_STATUS_VIEWER` — Library user assigned to `DSH_STATUS_SCHEDULE_APP`.

### Test Locales and Timezones

- Browser locales `en-US` and `de-DE`; timezone choices `UTC`, `Asia/Shanghai`, and `America/New_York`.

- Core Functional Flows
    - Schedule editor
        * <P1> Status schedule editor has stable layout and styling
            - Applies to: Library-Dashboard/authoring
            - As `USR_APP_SCHEDULE_ADMIN`, open the status schedule in the Application editor for `DSH_STATUS_SCHEDULE_APP` at 100% and 200% zoom and inspect labels, date inputs, time inputs, timezone selector, and Save control.
                - Oracle: Controls remain aligned and readable with no overlap or clipping, required fields use consistent styling, and each label retains a visible association with its input.
        * <P1> Timezone popup flips above when space below is limited
            - Applies to: Library-Dashboard/authoring
            - In `DSH_STATUS_SCHEDULE_APP`, resize the editor so there is not enough space below the timezone field—fewer than 160 pixels—open the timezone dropdown, and inspect its position and reachable choices.
                - Oracle: The timezone popup flips above the field, stays inside the viewport, and all choices remain reachable by scrolling.
        * <P0> Same-day end-date selection does not reset the chosen start time
            - Applies to: Library-Dashboard/authoring
            - In `DSH_STATUS_SCHEDULE_APP`, set the start date and time to `2026-08-12 09:30`, set the end date to the same day, then choose `17:00` and move focus away.
            - Iterates: same-day-window = 09:30 to 17:00; 00:00 to 23:59
                - Oracle: The selected start and end times remain unchanged, no warning rectangle appears for the valid window, and neither time selection resets.
        * <P0> Invalid time order shows a localized save error
            - Applies to: Library-Dashboard/authoring
            - In `DSH_STATUS_SCHEDULE_APP` using `de-DE`, set the same-day start time to `17:00` and end time to `16:59`, then choose Save.
                - Oracle: Save is blocked and one translated localized error message identifies that the end time must be later; no partial schedule is published.
        * <P1> Opening the timezone picker scrolls the selected timezone into view
            - Applies to: Library-Dashboard/authoring
            - In `DSH_STATUS_SCHEDULE_APP`, save `America/New_York`, reopen the editor, open the timezone dropdown, and inspect scroll position and selection state.
                - Oracle: `America/New_York` is visibly selected and automatically scrolled into view without moving keyboard focus to another option.
        * <P1> System Status time picker keeps bounded width
            - Applies to: Library-Dashboard/authoring
            - In `DSH_STATUS_SCHEDULE_APP`, open each System Status time picker at desktop width and at a 360-pixel viewport, then compare it with the owning input.
                - Oracle: The picker width stays within the viewport and does not grow beyond the editor panel; hour, minute, and action controls remain fully usable.
    - Scheduled visibility
        * <P0> Message appears only inside the timezone-adjusted schedule window
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - In `DSH_STATUS_SCHEDULE_APP`, publish a UTC schedule from `10:00` through `10:05`, observe as `USR_LIBRARY_STATUS_VIEWER` at `09:59:59`, `10:00:00`, `10:04:59`, and `10:05:00`, refreshing Library at each bounded instant.
            - Iterates: schedule-boundary = start inclusive; end exclusive
                - Oracle: The status banner is absent before start, visible at start and just before end, absent at end, and displays the published message text exactly once.

- EndToEnd
    - Status-message journeys
        * <P0> [happy-path] Publish a future window and observe its complete lifecycle
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - Configure a five-minute window in `DSH_STATUS_SCHEDULE_APP` using `Asia/Shanghai`, save, open Library as `USR_LIBRARY_STATUS_VIEWER`, advance through the start and end boundaries, and refresh after each boundary.
                - Oracle: The saved timezone and instants reopen unchanged, the banner appears during the window, and it disappears at the configured end.
        * <P1> [interruption] Cancel an unsaved schedule edit and reopen the published value
            - Applies to: Library-Dashboard/authoring
            - In `DSH_STATUS_SCHEDULE_APP`, change both dates and timezone, close the editor without saving, confirm the discard prompt, and reopen Project Status settings.
                - Oracle: The last published dates and timezone are restored and the discarded values never affect Library visibility.
        * <P1> [error-recovery] Correct an invalid same-day range and save
            - Applies to: Library-Dashboard/authoring; Library-Dashboard/consumption
            - In `DSH_STATUS_SCHEDULE_APP`, attempt to save an end time one minute before start, use the visible validation to change the end time to one minute after start, save, and open Library during the corrected window.
                - Oracle: The first save is rejected, the correction clears the message, the second save succeeds, and the banner is visible only during the corrected interval.
