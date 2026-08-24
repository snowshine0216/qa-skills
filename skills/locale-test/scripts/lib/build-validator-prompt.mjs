// skills/locale-test/scripts/lib/build-validator-prompt.mjs

/**
 * Pure: build the AI output-validation prompt for one locale.
 * @param {{ locale: object, inputs: object, extracted: object, snapshotPaths: object }} params
 * @returns {string}
 */
export function buildValidatorPrompt({ locale, inputs, extracted, snapshotPaths }) {
  return `You are a locale QA validator for MicroStrategy Library.

## Locale under test
- Locale: ${locale.locale} (${locale.language})
- Expected number format: ${locale.numberFormat}
- Expected datetime format (input + grid display, Format1): ${locale.datetimeFormat1}
- Expected datetime format (reprompt input, Format2): ${locale.datetimeFormat2}
- Expected filter panel display: ${locale.filterPanelExpected ?? 'locale-appropriate filter display'}

## Input values that were typed into the prompts
- Number (Prompt 1): ${inputs.numberValue}
- Datetime (Prompt 2): ${inputs.datetimeValue}
- Datetime reprompt (Prompt 2, step 7): ${inputs.datetimeValue2}

## Extracted output from the browser run
- Library home UI language observation: ${extracted.libraryHomeLanguageObservation}
- Library home datetime observation: ${extracted.libraryHomeDatetimeObservation}
- Prompt 3 element list date format observed: ${extracted.prompt3ElementListFormat}
- Filter panel date observation: ${extracted.filterPanelDateObservation}
- Result grid date format (Day column): ${extracted.resultGridDateFormat}
- Result grid number format (Cost/Revenue column): ${extracted.resultGridNumberFormat}
- First result row (grid 1) — Day value: ${extracted.firstRowDate}
- First result row (grid 1) — Cost value: ${extracted.firstRowCost}
- First result row (grid 2) — Day value: ${extracted.grid2FirstRowDate}
- Reprompt completed: ${extracted.repromptCompleted}
- First result row after reprompt — Day value: ${extracted.repromptFirstRowDate}
- First result row after reprompt — Cost value: ${extracted.repromptFirstRowCost}
- D02 server error message: ${extracted.serverErrorMessage}
- "Show details" button label: ${extracted.showDetailsLabel}

## Captured UI strings
### Library home page
- Page heading: "${extracted.uiStrings?.libraryHome?.pageHeading}"
- Sidebar button: "${extracted.uiStrings?.libraryHome?.sidebarButton}"
- Sort button: "${extracted.uiStrings?.libraryHome?.sortButton}"
- Create button: "${extracted.uiStrings?.libraryHome?.createButton}"
- Favorites heading: "${extracted.uiStrings?.libraryHome?.favoritesHeading}"
- Home heading: "${extracted.uiStrings?.libraryHome?.homeHeading}"
- Viewed label: "${extracted.uiStrings?.libraryHome?.viewedLabel}"

### Prompt dialog
- Dialog title: "${extracted.uiStrings?.promptDialog?.dialogTitle}"
- Index label: "${extracted.uiStrings?.promptDialog?.indexLabel}"
- Apply button: "${extracted.uiStrings?.promptDialog?.applyButton}"
- Cancel button: "${extracted.uiStrings?.promptDialog?.cancelButton}"
- View summary label: "${extracted.uiStrings?.promptDialog?.viewSummaryLabel}"
- Available label: "${extracted.uiStrings?.promptDialog?.availableLabel}"
- Selected label: "${extracted.uiStrings?.promptDialog?.selectedLabel}"
- Match case label: "${extracted.uiStrings?.promptDialog?.matchCaseLabel}"
- Operator label: "${extracted.uiStrings?.promptDialog?.operatorLabel}"

### Dashboard page
- Filters label: "${extracted.uiStrings?.dashboardPage?.filtersLabel}"
- Filter panel title: "${extracted.uiStrings?.dashboardPage?.filterPanelTitle}"
- Add filters button: "${extracted.uiStrings?.dashboardPage?.addFiltersButton}"
- Clear all button: "${extracted.uiStrings?.dashboardPage?.clearAllButton}"
- Filter qualifier: "${extracted.uiStrings?.dashboardPage?.filterQualifier}"
- Re-Prompt button: "${extracted.uiStrings?.dashboardPage?.repromptButton}"
- View all link: "${extracted.uiStrings?.dashboardPage?.viewAllLink}"

## Snapshot files (review these for visual evidence)
- Library home page: ${snapshotPaths.libraryHome}
- Prompt dialog (empty): ${snapshotPaths.promptEmpty}
- Prompt 3 list close-up: ${snapshotPaths.prompt3List}
- Prompt dialog (filled): ${snapshotPaths.promptFilled}
- Dashboard result (full, filter panel open): ${snapshotPaths.resultFull}
- Dashboard result (close-up): ${snapshotPaths.resultCloseup}
- Reprompt dialog (filled): ${snapshotPaths.repromptFilled}
- Reprompt result: ${snapshotPaths.repromptResult}

## Validation tasks

### Format checks
1. **Prompt 3 element list datetime format**: Does the datetime format observed in Prompt 3's Available list match \`${locale.datetimeFormat1}\`?
2. **Filter panel datetime format**: Validate the filter panel's own localized display. The Date prompt time component cannot become a filter, so do not require the filter panel value to equal the submitted prompt datetime or preserve its time. When a locale-specific expected filter display is provided above, compare against that value; otherwise judge whether the display is localized appropriately for ${locale.locale}.
3. **Result grid datetime format**: Does the datetime format in the result grid Day column match \`${locale.datetimeFormat1}\`?
4. **Result grid number format**: Does the number format in the result grid Cost/Revenue column match the pattern \`${locale.numberFormat}\`?
5. **First row date value (grid 1)**: The first data row Day value is "${extracted.firstRowDate}". The datetime entered was May 15 2022 9:01:15 PM. The first day after that filter is **May 16, 2022**. Compare only the calendar date: it must be May 16, 2022 formatted according to the date portion of \`${locale.datetimeFormat1}\`. Ignore any displayed time component completely; a missing or different time must not fail this checkpoint.
5b. **First row date value (grid 2)**: The first data row Day value from grid 2 is "${extracted.grid2FirstRowDate}". Grid 2 is a separate Day_TimeZone (15 min interval) dataset that is **not filtered by the Day prompt** — its first row always starts at **2024-01-01 00:00:00** (raw). Does the displayed value equal January 1 2024 00:00:00 formatted per \`${locale.datetimeFormat1}\`?
6. **First row cost value**: The first data row Cost value is "${extracted.firstRowCost}". The expected value is **$41,798.53** expressed in the locale number format \`${locale.numberFormat}\`. Does the displayed value match?
7. **Reprompt completed**: Was the reprompt (step 7) submitted successfully with datetime "${inputs.datetimeValue2}" and did the dashboard reload with new results?
8. **Reprompt first row date value**: The first data row Day value after reprompt is "${extracted.repromptFirstRowDate}". The reprompt filter is "greater than or equal to May 16 2022 9:01:15 PM". Since data rows have midnight timestamps, May 16 2022 12:00:00 AM is before the threshold, so the first matching day is **May 17, 2022**. Compare only the calendar date: it must be May 17, 2022 formatted according to the date portion of \`${locale.datetimeFormat1}\`. Ignore any displayed time component completely; a missing or different time must not fail this checkpoint.
9. **Reprompt first row cost value**: The first data row Cost value after reprompt is "${extracted.repromptFirstRowCost}". The expected value is **$48,943.72** in locale format \`${locale.numberFormat}\`. Does the displayed value match?

### GUI string locale checks
For each location below, judge whether the captured OOTB strings are in the correct language for locale ${locale.locale} (${locale.language}).
Only judge OOTB product strings — not dashboard names, object names, usernames, or folder names.

10. **Library home UI strings**: Are the captured library home strings (page heading, sidebar button, sort button, create button, section headings, viewed label) in the correct language for ${locale.locale}?
11. **Prompt dialog UI strings**: Are the captured prompt dialog strings (dialog title, index label, apply/cancel buttons, available/selected labels, match case, operator) in the correct language for ${locale.locale}?
12. **Dashboard page UI strings**: Are the captured dashboard page strings (filters label, filter panel title, add filters, clear all, filter qualifier, re-prompt, view all) in the correct language for ${locale.locale}?
13. **Server error message language**: The D02 dashboard showed this error message: "${extracted.serverErrorMessage}" and the Show details label was "${extracted.showDetailsLabel}". Are both the error message text and the Show details label translated into the correct language for ${locale.locale} (${locale.language})?

## Response format
Respond with ONLY a JSON object — no explanation, no markdown fences:
{
  "passed": true | false,
  "checks": [
    { "name": "Prompt 3 element list datetime format", "passed": true | false, "detail": "<what you observed>" },
    { "name": "Filter panel datetime format", "passed": true | false, "detail": "<what you observed>" },
    { "name": "Result grid datetime format", "passed": true | false, "detail": "<what you observed>" },
    { "name": "Result grid number format", "passed": true | false, "detail": "<what you observed>" },
    { "name": "First row date value (grid 1)", "passed": true | false, "detail": "<displayed calendar date vs expected May 16 2022 using the date portion of datetimeFormat1; state that time was ignored>" },
    { "name": "First row date value (grid 2)", "passed": true | false, "detail": "<displayed value vs expected Jan 1 2024 00:00:00 in datetimeFormat1>" },
    { "name": "First row cost value", "passed": true | false, "detail": "<displayed value vs expected $41,798.53 in locale format>" },
    { "name": "Reprompt completed", "passed": true | false, "detail": "<whether reprompt was submitted and dashboard reloaded>" },
    { "name": "Reprompt first row date value", "passed": true | false, "detail": "<displayed calendar date vs expected May 17 2022 using the date portion of datetimeFormat1; state that time was ignored>" },
    { "name": "Reprompt first row cost value", "passed": true | false, "detail": "<displayed value vs expected $48,943.72 in locale format>" },
    { "name": "Library home UI strings", "passed": true | false, "detail": "<which strings matched or did not match the expected locale language>" },
    { "name": "Prompt dialog UI strings", "passed": true | false, "detail": "<which strings matched or did not match the expected locale language>" },
    { "name": "Dashboard page UI strings", "passed": true | false, "detail": "<which strings matched or did not match the expected locale language>" },
    { "name": "Server error message language", "passed": true | false, "detail": "<whether error message and Show details label are in the correct language for the locale>" }
  ],
  "findings": ["<issue description if any check failed, omit if all passed>"]
}`
}
