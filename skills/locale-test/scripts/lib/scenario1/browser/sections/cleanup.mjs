const outputSchema = `{
  "libraryHomeLanguageObservation": "<UI language observed on Library home — nav labels, button text>",
  "libraryHomeDatetimeObservation": "<any datetime shown on Library home and its format>",
  "prompt3ElementListFormat": "<date format observed in Prompt 3 Available list, e.g. M/D/YYYY>",
  "filterPanelDateObservation": "<date shown in filter panel on result page and its format>",
  "resultGridDateFormat": "<date format in result grid Day column, e.g. M/D/YYYY>",
  "resultGridNumberFormat": "<number format in result grid Cost/Revenue column, e.g. $19,356.86>",
  "firstRowDate": "<exact Day value from the first data row in grid 1>",
  "firstRowCost": "<exact Cost value from the first data row in grid 1>",
  "grid2FirstRowDate": "<exact Day value from the first data row in grid 2>",
  "repromptCompleted": false,
  "repromptFirstRowDate": "<exact Day value from the first data row after reprompt>",
  "repromptFirstRowCost": "<exact Cost value from the first data row after reprompt>",
  "serverErrorMessage": "<full error message text shown in the D02 error dialog, including title and body>",
  "showDetailsLabel": "<exact text of the Show details button/link>",
  "blockers": ["<BLOCKED: stage: reason; use [] when no blocker occurred>"],
  "uiStrings": {
    "libraryHome": {
      "pageHeading": "<exact text of page heading>",
      "sidebarButton": "<exact text of sidebar toggle button>",
      "sortButton": "<exact text of sort button>",
      "createButton": "<exact text of create button>",
      "favoritesHeading": "<exact text of Favorites section heading>",
      "homeHeading": "<exact text of Home section heading>",
      "viewedLabel": "<exact word used for 'Viewed' on cards>"
    },
    "promptDialog": {
      "dialogTitle": "<exact text of dialog title>",
      "indexLabel": "<exact text of Index panel label>",
      "applyButton": "<exact text of Apply button>",
      "cancelButton": "<exact text of Cancel button>",
      "viewSummaryLabel": "<exact text of View summary toggle>",
      "availableLabel": "<exact text of Available list label>",
      "selectedLabel": "<exact text of Selected list label>",
      "matchCaseLabel": "<exact text of Match case checkbox>",
      "operatorLabel": "<exact text of operator dropdown>"
    },
    "dashboardPage": {
      "filtersLabel": "<exact text of Filters bar label>",
      "filterPanelTitle": "<exact text of Filter panel title>",
      "addFiltersButton": "<exact text of Add Filters button>",
      "clearAllButton": "<exact text of Clear All Filters button>",
      "filterQualifier": "<exact qualifier word, e.g. After>",
      "repromptButton": "<exact text of Re-Prompt button>",
      "viewAllLink": "<exact text of View all link>"
    }
  }
}`

export function cleanupSection({ outputDir, pw }) {
  return `### MANDATORY CLEANUP

This section is mandatory on success, failure, and blocked paths. If a prior stage failed, first record \`BLOCKED: <stage>: <reason>\` in every affected observation field and use the same blocker text for later skipped observations. Write a JSON file at ${outputDir}/extracted-output.json:
\`\`\`json
${outputSchema}
\`\`\`
Set \`repromptCompleted\` to true only after observing the reprompt result. Always set it to false for BLOCKED or unfinished runs. Preserve every blocker reason in \`blockers\` and in each affected observation field; use an empty blockers array only on a run with no blocker.

Close only the named browser session, even when an earlier browser command failed:
\`\`\`bash
${pw} close
\`\`\`

## Done
Only after the close command finishes, report "BROWSER_RUN_COMPLETE" for a fully successful run or "BROWSER_RUN_BLOCKED" with the recorded reason for a blocked/failed run.`
}
