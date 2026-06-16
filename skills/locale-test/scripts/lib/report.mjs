// skills/locale-test/scripts/lib/report.mjs

/**
 * Pure: render a per-locale Markdown report from structured result data.
 * @param {{ locale, dashboard, inputs, validation, runDate, screenshotDir }} params
 * @returns {string}
 */
export function renderLocaleReport({ locale, dashboard, inputs, validation, runDate, screenshotDir }) {
  const status = validation.passed ? '✅ PASSED' : '❌ FAILED'
  const checksTable = validation.checks.map(c =>
    `| ${c.name} | ${c.passed ? '✅' : '❌'} | ${c.detail} |`
  ).join('\n')

  const findingsSection = validation.findings.length > 0
    ? validation.findings.map(f => `- ${f}`).join('\n')
    : '_None_'

  return `# Locale Test Report: ${locale.locale} (${locale.language})
**Run date:** ${runDate}
**User:** ${locale.user}
**Dashboard:** ${dashboard.name} (${dashboard.id})

## Result: ${status}

---

## 1. Library Home Page
📎 [screenshot: ${screenshotDir}/01-library-home.png]

## 2. Prompt Dialog
📎 [screenshot: ${screenshotDir}/02-prompt-empty.png]

## 3. Prompt Inputs
| Prompt Type | Value Entered | Format Expected |
|-------------|--------------|----------------|
| Number | ${inputs.numberValue} | ${locale.numberFormat} |
| Date | ${inputs.dateValue} | ${locale.dateFormat} |
| Datetime | ${inputs.datetimeValue} | ${locale.datetimeFormat} |
📎 [screenshot: ${screenshotDir}/03-prompt-filled.png]

## 4. Dashboard Output
📎 [screenshot: ${screenshotDir}/04-result-full.png]
📎 [screenshot: ${screenshotDir}/05-result-closeup.png]

## 5. Output Validation
| Check | Status | Detail |
|-------|--------|--------|
${checksTable}

## 6. Findings
${findingsSection}
`
}
