import { browserCommand } from '../commands.mjs'

function outputSchema() {
  return `{
  "libraryHome": { "uiObservation": "<strings>" },
  "dashboardAuthoring": { "uiObservation": "<strings>" },
  "dashboardFilter": { "uiObservation": "<strings>", "dayDatetimeObservation": "<value>", "costNumberObservation": "<value>", "datePickerUiObservation": "<strings>", "datePickerValueObservation": "<value>" },
  "dashboardGrids": { "first": { "datetimeObservation": "<values>", "numberObservation": "<values>" }, "second": { "datetimeObservation": "<values>" } },
  "reportView": { "uiObservation": "<strings>", "gridDateObservation": "<values>", "gridNumberObservation": "<values>" },
  "reportAuthoring": { "editorUiObservation": "<strings>", "filterPanelUiObservation": "<strings>", "filterPanelNumberObservation": "<values>", "formatPanelUiObservation": "<strings>", "themePanelUiObservation": "<strings>" },
  "reportPrompt": { "uiObservation": "<strings>", "datetimeObservation": "<values>", "numberObservation": "<values>" },
  "reportResult": { "gridDateObservation": "<values>", "gridNumberObservation": "<values>" },
  "libraryBlades": { "favoriteUiObservation": "<strings>", "recentUiObservation": "<strings>", "snapshotsUiObservation": "<strings>", "bookmarksUiObservation": "<strings>", "insightsUiObservation": "<strings>", "subscriptionsUiObservation": "<strings>", "cardsUiObservation": "<strings>", "browseFoldersUiObservation": "<strings>" },
  "libraryToolbar": { "dashboardUiObservation": "<strings>", "bookmarkListUiObservation": "<strings>", "bookmarkDatetimeObservation": "<value>", "shareListUiObservation": "<strings>" },
  "returnedToLibraryHome": false,
  "blockers": ["<BLOCKED: stage: reason; use [] when no blocker occurred>"]
}`
}

export function cleanupSection({ outputDir, browser }) {
  return `## MANDATORY CLEANUP

This section is mandatory on success, failure, and blocked paths. If a prior stage failed, first record \`BLOCKED: <stage>: <reason>\` in each affected observation field and use the same blocker text for every later checkpoint that was skipped. Then write ${outputDir}/extracted-output.json as valid JSON with exactly this structure:
\`\`\`json
${outputSchema()}
\`\`\`
Set \`returnedToLibraryHome\` to true only after observing real Library Home content at the final return. Always set it to false for BLOCKED or unfinished runs. Preserve every blocker reason in \`blockers\` and in each affected observation field; use an empty blockers array only on a run with no blocker.
File count alone is not artifact verification. For every checkpoint, verify real target-surface evidence or an explicit blocker in the related observation; verify every present PNG has the expected identity and dimensions. Do not report \`BROWSER_RUN_COMPLETE\` merely because 25 files exist. Close only this named session, even when an earlier browser command failed:
\`\`\`bash
${browserCommand(browser, 'close')}
\`\`\`
Only after the close command finishes, report \`BROWSER_RUN_COMPLETE\` for a fully successful run or \`BROWSER_RUN_BLOCKED\` with the recorded reason for a blocked/failed run.`
}
