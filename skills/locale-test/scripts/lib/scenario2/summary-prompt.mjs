/**
 * Pure: build the Scenario 2 consolidated-report prompt.
 * @param {{ localeResults: Array, objects: object, outputDir: string }} params
 * @returns {string}
 */
export function buildScenario2SummaryPrompt({ localeResults, objects, outputDir }) {
  const reports = localeResults
    .map(result => `- ${result.locale} (${result.language}): ${result.reportPath}`)
    .join('\n')

  return `Read every Scenario 2 per-locale report and write a consolidated Markdown summary. You must derive every status from those report files; never assume a locale passed. Each complete per-locale validation has exactly 34 checks.

- Dashboard Authoring object: ${objects.dashboardAuthoring.name}
- Report Authoring object: ${objects.reportAuthoring.name}
- Bookmark/Share toolbar object: ${objects.libraryToolbar.name}
- Output: ${outputDir}/summary.md

Reports:
${reports}

Use this presentation contract:

# Scenario 2 Locale Test Summary
## Summary
Show total, passed, and failed locale counts plus the two tested object names.

## Pass/Fail Matrix
Use one row per locale and columns for Overall, Dashboard Authoring, Dashboard Filter and date picker, Report View, Report Authoring panels, Report Prompt/result, Library Home blades, Bookmark/Share toolbar, and Return to Library home.

## Failures
For every failed or missing-evidence check, list locale, surface, check, observed detail, and report link. Write _None_ if there are no failures.

## Aggregated Findings
Group repeated findings across locales without hiding locale-specific details.

## Per-Locale Detail
For every locale, link its report and summarize its result and evidence completeness.`
}
