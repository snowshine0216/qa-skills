// skills/locale-test/scripts/lib/build-summary-prompt.mjs

/**
 * Pure: build the consolidated summary generation prompt.
 * @param {{ localeResults: Array, dashboard: object, outputDir: string }} params
 * @returns {string}
 */
export function buildSummaryPrompt({ localeResults, dashboard, outputDir }) {
  const totalPassed = localeResults.filter(r => r.passed).length
  const total = localeResults.length
  const rows = localeResults
    .map(r => `| ${r.locale} | ${r.language} | ${r.passed ? 'PASSED' : 'FAILED'} | ${r.reportPath} |`)
    .join('\n')

  return `You are a QA report writer. Read the per-locale report files listed below and generate a consolidated summary report.

## Run metadata
- Dashboard: ${dashboard.name} (${dashboard.id})
- Total locales tested: ${total}
- Passed: ${totalPassed} / ${total}

## Per-locale results

| Locale | Language | Result | Report path |
|--------|----------|--------|-------------|
${rows}

## Instructions
1. Read each report file at the paths above.
2. Write a consolidated Markdown summary to: ${outputDir}/summary.md

The summary must contain these sections:

### 1. Header
- Run date (today)
- Dashboard name and ID
- Locales tested: ${total}
- Overall: ${totalPassed}/${total} PASSED

### 2. Pass/Fail Matrix
A table with columns: Locale | Language | Home UI | Prompts | Output | Overall
One row per locale. Use ✅ or ❌ for each check dimension based on the detail reports.

### 3. Failures
For each failed locale: locale name, what failed (which check dimension), one-line description, link to detail report.
If no failures, write "All locales passed."

### 4. Aggregated Findings
Any patterns across locales (e.g. "All Spanish locales passed number formatting"). If no patterns, write "No cross-locale patterns observed."

Write the summary now to ${outputDir}/summary.md.`
}
