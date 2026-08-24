const checkNames = [
  'Library home UI language',
  'Dashboard authoring UI language',
  'Dashboard Day filter date format',
  'Dashboard date picker UI language',
  'Dashboard date picker value format',
  'Dashboard Cost number format',
  'Dashboard grid 1 datetime format',
  'Dashboard grid 1 number format',
  'Dashboard grid 2 datetime format',
  'Report view UI language',
  'Report grid datetime format',
  'Report grid number format',
  'Report editor UI language',
  'Report Filter panel UI language',
  'Report Filter panel metric number format',
  'Report Format panel UI language',
  'Report Theme panel UI language',
  'Report prompt UI language',
  'Report prompt date format',
  'Report prompt default number value',
  'Report result grid datetime format',
  'Report result grid number format',
  'Library Favorite blade UI language',
  'Library Recent blade UI language',
  'Library Snapshots blade UI language',
  'Library Bookmarks blade UI language',
  'Library Insights blade UI language',
  'Library Subscriptions blade UI language',
  'Library Cards blade UI language',
  'Library Browse Folders blade UI language',
  'Dashboard bookmark toolbar UI language',
  'Dashboard bookmark datetime format',
  'Dashboard Share toolbar UI language',
  'Returned to Library home',
]

/** Pure: remove the time portion at the first standalone hour token. */
export function extractDatePattern(datetimePattern) {
  const hourTokenIndex = datetimePattern.search(/(?:^|\s)[HhKk]+(?=[:\s])/)
  return hourTokenIndex === -1
    ? datetimePattern.trim()
    : datetimePattern.slice(0, hourTokenIndex).trim()
}

/**
 * Pure: build Scenario 2 validation instructions for one locale.
 * @param {{ locale: object, extracted: object, snapshotPaths: object }} params
 * @returns {string}
 */
export function buildScenario2ValidatorPrompt({ locale, expected, extracted, snapshotPaths }) {
  const checks = checkNames.map(name => `- ${name}`).join('\n')
  const datePattern = extractDatePattern(locale.datetimeFormat1)
  const gridDateRules = [
    'Dashboard grid 1 datetime format',
    'Dashboard grid 2 datetime format',
    'Report grid datetime format',
    'Report result grid datetime format',
  ].map(name => `- For ${name}: compare only the calendar-date portion against ${datePattern}. Ignore whether time is present and ignore hour, minute, and second values.`).join('\n')
  const localeSpecificExceptions = locale.locale === 'fr-BE'
    ? '\n- For fr-BE number-format checks, accept a period as the grouping separator even when the configured example uses a narrow no-break space; this product display is expected.'
    : ''

  return `You are validating MicroStrategy Library locale Scenario 2.

## Locale expectations
- Locale: ${locale.locale} (${locale.language})
- Grid date format: ${datePattern}
- Bookmark date format: ${datePattern}
- Report prompt date format: ${datePattern}
- Number format: ${locale.numberFormat}
- Dashboard filter logical date: ${expected.dashboardFilterDate}
- Report prompt logical date: ${expected.reportPromptDate}
- Report prompt logical default number: ${expected.reportPromptNumber}

## Browser evidence
${JSON.stringify(extracted, null, 2)}

## Screenshot paths
${JSON.stringify(snapshotPaths, null, 2)}

## Required checks
${checks}

Judge only OOTB product strings for locale language. Object names, attribute/metric names, and data values are user-defined and are not translation failures. For grid date and number checks, compare the observed display with the configured locale formats under the exceptions below.

Validate each Library blade, authoring panel, bookmark list, and Share list only from its own captured observation and screenshot. Do not pass a surface using strings captured from a different page. A missing, empty, or unopened surface fails its check.

Apply these Scenario 2 exceptions:
- For Dashboard Day filter date format, require the logical date ${expected.dashboardFilterDate} in the locale's configured date pattern; compare only the calendar date. Ignore the displayed time and day-period wording such as AM/PM, 上午, or 凌晨.
${gridDateRules}
- For Dashboard Cost number format, compare the numeric value, sign, and decimal separator. Do not compare grouping separators; grouping may be omitted.
- For Report prompt date format, require the logical date ${expected.reportPromptDate} using the configured ${datePattern} date pattern from Datetime Format1. Compare only the calendar-date portion. Ignore whether time is present and ignore hour, minute, and second values.
- For Dashboard bookmark datetime format, compare only the bookmark's calendar-date portion. It must match the configured ${datePattern} display pattern, not a hard-coded date value. Ignore whether a time is displayed and ignore its hour, minute, and second.
- For Report Filter panel metric number format, compare the numeric value, sign, and decimal separator. Do not compare grouping separators; grouping may be omitted.
- For Report prompt default number value, verify numeric value ${expected.reportPromptNumber}. Do not compare grouping separators because prompt defaults intentionally display without grouping.
${localeSpecificExceptions}

A panel passes only when it was visibly opened and its captured strings are in ${locale.language}. The overall passed field is true only when every check passes under these rules.

Return ONLY JSON:
{
  "passed": true,
  "checks": [
    { "name": "<one exact required check name>", "passed": true, "detail": "<observed evidence>" }
  ],
  "findings": []
}
Include exactly one checks entry for every required check name, in the listed order.`
}
