function validationEvidence(label, source) {
  return `### ${label} validation evidence

Source file: ${source.validationPath}

\`\`\`json
${JSON.stringify(source.validation, null, 2)}
\`\`\``
}

export function buildLocaleSummaryPrompt(artifact, outputFile) {
  const { locale, scenario1, scenario2 } = artifact
  return `Write the complete cross-Scenario Markdown summary for locale ${locale} to:
${outputFile}

Read these four source artifacts before writing:
- Scenario 1 report: ${scenario1.reportPath}
- Scenario 1 validation: ${scenario1.validationPath}
- Scenario 2 report: ${scenario2.reportPath}
- Scenario 2 validation: ${scenario2.validationPath}

The validation files are authoritative. Scenario 1 must have all 14 checks and Scenario 2 must have all 34 checks, for exactly 48 combined checks. Do not add, drop, merge, rename, or reorder checks. For each check, render Status as PASS only when passed is true and FAIL only when passed is false. In every result and failure table, copy every check name and detail character-for-character from validation.json; do not paraphrase, normalize punctuation, or substitute report wording. Copy findings from each validation findings array without rewriting them.

Use exactly this heading order and table shape, matching the established cross-Scenario report:

# ${locale} Complete Cross-Scenario Summary

## Sources
Link the Scenario 1 and Scenario 2 report paths.

## Overall counts
Use a table with columns Scenario | Checks | PASS | FAIL and rows Scenario 1, Scenario 2, and Combined.

## Failures only
Use a table with columns Scenario | Check | Reason. Include every failed check and no passed checks. Write _None_ when there are no failures.

## Scenario 1 Check Results
Use a table with columns Check | Status | Reason containing all 14 checks in validation order.

## Scenario 2 Check Results
Use a table with columns Check | Status | Reason containing all 34 checks in validation order.

## Findings
Add ### Scenario 1 and ### Scenario 2 subsections. Use _None_ when a findings array is empty.

Do not introduce other sections. Output only the Markdown document, with no code fence or commentary.

${validationEvidence('Scenario 1', scenario1)}

${validationEvidence('Scenario 2', scenario2)}`
}

function localeSourceBlock(artifact, outputDir) {
  const summaryPath = `${outputDir}/${artifact.locale}/summary.md`
  return `### ${artifact.locale}
- Cross-Scenario summary: ${summaryPath}
- Scenario 1 report: ${artifact.scenario1.reportPath}
- Scenario 1 validation: ${artifact.scenario1.validationPath}
- Scenario 2 report: ${artifact.scenario2.reportPath}
- Scenario 2 validation: ${artifact.scenario2.validationPath}`
}

export function buildConsolidatedSummaryPrompt(artifacts, outputDir) {
  const sources = artifacts.map(artifact => localeSourceBlock(artifact, outputDir)).join('\n\n')
  return `After every per-locale cross-Scenario summary has been generated, read all listed summaries, reports, and validations and write the consolidated Markdown report to:
${outputDir}/summary.md

Use exactly this heading order:

# Locale Test Cross-Scenario Summary

## Environment and scope
Report only environment, run, user/locale scope, browser mode, and tested objects supported by the source reports. Mark unavailable facts as not recorded; do not invent them.

## Results
Show a Scenario totals table with Scenario 1, Scenario 2, and Combined rows. Compute check, passed, failed, and locale-pass totals from the validations. Each locale contributes exactly 14 Scenario 1 checks and 34 Scenario 2 checks.

## Per-locale matrix
Use one row per locale in the supplied sorted order. Include S1 pass/fail, S2 pass/fail, combined pass/fail, and a Reports column linking that locale's Scenario 1 report, Scenario 2 report, and cross-Scenario summary. Every locale report link listed below must appear.

## Aggregated failures
Group repeated failures without hiding locale-specific failures or changing validation reasons.

## Evidence completeness
Summarize available/missing evidence from the reports and validations. Distinguish artifact presence from validation-level missing evidence and do not infer evidence that is not recorded.

Output only the Markdown document, with no code fence or commentary.

Authoritative locale sources:

${sources}`
}
