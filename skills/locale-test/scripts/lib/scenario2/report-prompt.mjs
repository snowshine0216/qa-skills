/**
 * Pure: build the per-locale Scenario 2 report contract.
 * @param {{ locale: object, objects: object, paths: object, runDate: string, browserMode: string }} params
 * @returns {string}
 */
export function buildScenario2ReportPrompt({ locale, objects, paths, runDate, browserMode }) {
  return `Read ${paths.validation}, ${paths.extracted}, and ${paths.inputs}, then write a Markdown report to ${paths.report}.

The report must contain these sections and derive every status from validation.json:

# Scenario 2 — ${locale.locale} (${locale.language})
- Run date: ${runDate}
- User: ${locale.user}
- Browser mode: ${browserMode}
- Dashboard Authoring object: ${objects.dashboardAuthoring.name}
- Report Authoring object: ${objects.reportAuthoring.name}
- Bookmark/Share toolbar object: ${objects.libraryToolbar.name}
- Result: PASSED or FAILED from the validation.json passed field

## Inputs
Show every generated input value and its configured locale format.

## Validation Results
Render exactly 34 checks from validation.json in order with Check, Status, and Detail columns. Include every check and do not omit passing checks.

## Surface Results
Summarize Dashboard Authoring including grid 1 datetime and metric, grid 2 datetime only, and Cost; Dashboard Filter and date picker; Report consumption; Report Authoring panels and Filter metric value; Report Prompt and applied result grid; all Library Home blades; the bookmark/share toolbar; and return to Library home. Do not add a Report Filter panel datetime result.

## Screenshot Evidence
Link all screenshots under ${paths.screenshots}, grouped by the surface they prove. Clearly identify missing evidence.

## Findings
List every finding from validation.json, or write _None_ when the array is empty.`
}
