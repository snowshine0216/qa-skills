import { SCENARIO2_VALIDATION_CHECK_NAMES } from '../contracts/locale-validation.mjs'

/** Pure: remove the time portion at the first standalone hour token. */
export function extractDatePattern(datetimePattern) {
  const hourTokenIndex = datetimePattern.search(/(?:^|\s)[HhKk]+(?=[:\s])/)
  return hourTokenIndex === -1
    ? datetimePattern.trim()
    : datetimePattern.slice(0, hourTokenIndex).trim()
}

function validatorContext(locale) {
  const datePattern = extractDatePattern(locale.datetimeFormat1)
  const gridChecks = [
    'Dashboard grid 1 datetime format', 'Dashboard grid 2 datetime format',
    'Report grid datetime format', 'Report result grid datetime format',
  ]
  return {
    datePattern,
    checks: SCENARIO2_VALIDATION_CHECK_NAMES.map(name => `- ${name}`).join('\n'),
    gridDateRules: gridChecks.map(name => `- For ${name}: compare only the calendar-date portion against ${datePattern}. Ignore whether time is present and ignore hour, minute, and second values.`).join('\n'),
    localeSpecificExceptions: locale.locale === 'fr-BE'
      ? '\n- For fr-BE number-format checks, accept a period as the grouping separator even when the configured example uses a narrow no-break space; this product display is expected.'
      : '',
  }
}

function evidenceSection({ locale, expected, extracted, snapshotPaths }, rules) {
  return `You are validating MicroStrategy Library locale Scenario 2.

## Locale expectations
- Locale: ${locale.locale} (${locale.language})
- Grid date format: ${rules.datePattern}
- Bookmark date format: ${rules.datePattern}
- Report prompt date format: ${rules.datePattern}
- Number format: ${locale.numberFormat}
- Dashboard filter logical date: ${expected.dashboardFilterDate}
- Report prompt logical date: ${expected.reportPromptDate}
- Report prompt logical default number: ${expected.reportPromptNumber}

## Browser evidence
${JSON.stringify(extracted, null, 2)}

## Screenshot paths
${JSON.stringify(snapshotPaths, null, 2)}

## Required checks
${rules.checks}`
}

function sharedRules() {
  return `Judge only OOTB product strings for locale language. Object names, attribute/metric names, and data values are user-defined and are not translation failures. For grid date and number checks, compare the observed display with the configured locale formats under the exceptions below.

Validate each Library blade, authoring panel, bookmark list, and Share list only from its own captured observation and screenshot. Do not pass a surface using strings captured from a different page. A missing, empty, or unopened surface fails its check.`
}

function exceptionRules({ locale, expected }, rules) {
  return `Apply these Scenario 2 exceptions:
- For Dashboard Day filter date format, require the logical date ${expected.dashboardFilterDate} in the locale's configured date pattern; compare only the calendar date. Ignore the displayed time and day-period wording such as AM/PM, 上午, or 凌晨.
${rules.gridDateRules}
- For Dashboard Cost number format, compare the numeric value, sign, and decimal separator. Do not compare grouping separators; grouping may be omitted.
- For Report prompt date format, require the logical date ${expected.reportPromptDate} using the configured ${rules.datePattern} date pattern from Datetime Format1. Compare only the calendar-date portion. Ignore whether time is present and ignore hour, minute, and second values.
- For Dashboard bookmark datetime format, compare only the bookmark's calendar-date portion. It must match the configured ${rules.datePattern} display pattern, not a hard-coded date value. Ignore whether a time is displayed and ignore its hour, minute, and second.
- For Report Filter panel metric number format, compare the numeric value, sign, and decimal separator. Do not compare grouping separators; grouping may be omitted.
- For Report prompt default number value, verify numeric value ${expected.reportPromptNumber}. Do not compare grouping separators because prompt defaults intentionally display without grouping.
${rules.localeSpecificExceptions}

A panel passes only when it was visibly opened and its captured strings are in ${locale.language}. The overall passed field is true only when every check passes under these rules.`
}

function responseSection() {
  return `Return ONLY JSON:
{
  "passed": true,
  "checks": [
    { "name": "<one exact required check name>", "passed": true, "detail": "<observed evidence>" }
  ],
  "findings": []
}
Include exactly one checks entry for every required check name, in the listed order. Each detail must be a non-empty string. findings must be an array containing only strings, and overall passed must be true if and only if every check passed.`
}

/** Pure: build Scenario 2 validation instructions for one locale. */
export function buildScenario2ValidatorPrompt(context) {
  const rules = validatorContext(context.locale)
  return [
    evidenceSection(context, rules), sharedRules(),
    exceptionRules(context, rules), responseSection(),
  ].join('\n\n')
}
