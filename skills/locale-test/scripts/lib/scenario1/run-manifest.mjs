import { resolve } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { buildBrowserPrompt } from './browser/build-browser-prompt.mjs'
import { buildInputPrompt } from '../build-input-prompt.mjs'
import { buildSummaryPrompt } from '../build-summary-prompt.mjs'
import { buildValidatorPrompt } from './validator-prompt.mjs'

const extractedValue = '{{from extracted-output.json}}'

function sessionName(locale) {
  return `locale-s1-${locale.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
}

function pathsFor(outputDir) {
  const screenshots = resolve(outputDir, 'screenshots')
  return {
    inputs: resolve(outputDir, 'inputs.json'),
    extracted: resolve(outputDir, 'extracted-output.json'),
    validation: resolve(outputDir, 'validation.json'),
    report: resolve(outputDir, 'report.md'),
    screenshots,
  }
}

function extractedPlaceholders() {
  return {
    libraryHomeLanguageObservation: extractedValue,
    libraryHomeDatetimeObservation: extractedValue,
    prompt3ElementListFormat: extractedValue,
    filterPanelDateObservation: extractedValue,
    resultGridDateFormat: extractedValue,
    resultGridNumberFormat: extractedValue,
    firstRowDate: extractedValue,
    firstRowCost: extractedValue,
    grid2FirstRowDate: extractedValue,
    repromptCompleted: extractedValue,
    repromptFirstRowDate: extractedValue,
    repromptFirstRowCost: extractedValue,
    serverErrorMessage: extractedValue,
    showDetailsLabel: extractedValue,
    uiStrings: {
      libraryHome: {
        pageHeading: extractedValue, sidebarButton: extractedValue, sortButton: extractedValue,
        createButton: extractedValue, favoritesHeading: extractedValue, homeHeading: extractedValue,
        viewedLabel: extractedValue,
      },
      promptDialog: {
        dialogTitle: extractedValue, indexLabel: extractedValue, applyButton: extractedValue,
        cancelButton: extractedValue, viewSummaryLabel: extractedValue, availableLabel: extractedValue,
        selectedLabel: extractedValue, matchCaseLabel: extractedValue, operatorLabel: extractedValue,
      },
      dashboardPage: {
        filtersLabel: extractedValue, filterPanelTitle: extractedValue, addFiltersButton: extractedValue,
        clearAllButton: extractedValue, filterQualifier: extractedValue, repromptButton: extractedValue,
        viewAllLink: extractedValue,
      },
    },
  }
}

function snapshotPaths(screenshots) {
  return {
    libraryHome: resolve(screenshots, '01-library-home.png'),
    promptEmpty: resolve(screenshots, '02-prompt-empty.png'),
    prompt3List: resolve(screenshots, '02b-prompt3-list.png'),
    promptFilled: resolve(screenshots, '03-prompt-filled.png'),
    resultFull: resolve(screenshots, '04-result-full.png'),
    resultCloseup: resolve(screenshots, '05-result-closeup.png'),
    repromptFilled: resolve(screenshots, '06-reprompt-filled.png'),
    repromptResult: resolve(screenshots, '07-reprompt-result.png'),
  }
}

function localeTask({ locale, dashboard, outputDir, runDate, playwrightConfigPath }) {
  const paths = pathsFor(outputDir)
  const inputs = {
    numberValue: '{{numberValue}}',
    datetimeValue: '{{datetimeValue}}',
    datetimeValue2: '{{datetimeValue2}}',
  }
  const browserPrompt = buildBrowserPrompt({
    locale, dashboard, inputs, outputDir,
    browser: { sessionName: sessionName(locale.locale), configPath: playwrightConfigPath },
  })
  const validatorPrompt = buildValidatorPrompt({
    locale, inputs, extracted: extractedPlaceholders(), snapshotPaths: snapshotPaths(paths.screenshots),
  })
  return `## Locale: ${locale.locale} (${locale.language})

### Phase 1 — Generate locale-correct input values
${buildInputPrompt(locale)}
Write the JSON result to: ${paths.inputs}

### Phase 2 — Run browser automation
Read the inputs from ${paths.inputs}, then execute the browser steps below.
Replace {{numberValue}}, {{datetimeValue}}, {{datetimeValue2}} with the actual values from ${paths.inputs}.

${browserPrompt}

### Phase 3 — Validate output
Read ${paths.extracted}, then validate the output.
Replace all {{from extracted-output.json}} placeholders with the actual values from ${paths.extracted}.

${validatorPrompt}
Write the JSON result to: ${paths.validation}

### Phase 4 — Write per-locale report
Read ${paths.validation} and ${paths.inputs}, then write a Markdown report to: ${paths.report}

The report must include:
- Header: locale ${locale.locale} (${locale.language}), run date ${runDate}, user ${locale.user}, dashboard ${dashboard.name}
- Result: PASSED or FAILED (from validation.json passed field)
- Section 1: Library Home Page — language + datetime check result + link to screenshots/01-library-home.png
- Section 2: Prompt Dialog — language check result + link to screenshots/02-prompt-empty.png
- Section 3: Prompt Inputs table — Number/Datetime rows with value entered and format expected
- Section 4: Dashboard Output — links to screenshots/04-result-full.png and screenshots/05-result-closeup.png
- Section 4b: Reprompt — link to screenshots/06-reprompt-filled.png and screenshots/07-reprompt-result.png
- Section 5: Output Validation table — all checks from validation.json with name/status/detail columns
- Section 6: Findings — list from validation.json findings array (or "_None_" if empty)
`
}

function localePlan({ locale, dashboard, outputBase, runDate, playwrightConfigPath }) {
  const outputDir = resolve(outputBase, locale.locale)
  const reportPath = resolve(outputDir, 'report.md')
  return {
    outputDir,
    result: { locale: locale.locale, language: locale.language, passed: null, reportPath },
    request: buildDispatchRequest({
      agentName: 'locale-playwright-runner',
      args: {
        task: localeTask({ locale, dashboard, outputDir, runDate, playwrightConfigPath }),
        label: `locale-test-${locale.locale}`,
        mode: 'run', runtime: 'subagent', output_file: `locale-${locale.locale}.txt`,
      },
    }),
  }
}

export function buildScenario1RunManifest({ locales, dashboard, outputBase, runDate, playwrightConfigPath }) {
  const plans = locales.map(locale => localePlan({ locale, dashboard, outputBase, runDate, playwrightConfigPath }))
  const summaryTask = buildSummaryPrompt({
    localeResults: plans.map(({ result }) => result), dashboard, outputDir: outputBase,
  })
  const summaryRequest = buildDispatchRequest({
    agentName: 'locale-summary-generator',
    args: {
      task: summaryTask, label: 'locale-test-summary', mode: 'run', runtime: 'subagent',
      output_file: 'summary.txt',
    },
  })
  return {
    outputDirs: plans.map(({ outputDir }) => outputDir),
    manifest: { sequential: true, requests: [...plans.map(({ request }) => request), summaryRequest] },
  }
}
