import { resolve } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { buildInputPrompt } from '../build-input-prompt.mjs'
import { buildScenario2BrowserPrompt } from './browser/build-browser-prompt.mjs'
import { buildScenario2ReportPrompt } from './report-prompt.mjs'
import { buildScenario2SummaryPrompt } from './summary-prompt.mjs'
import { buildScenario2ValidatorPrompt } from './validator-prompt.mjs'

const extractedValue = '{{from extracted-output.json}}'

function extractedPlaceholders() {
  return {
    libraryHome: { uiObservation: extractedValue },
    dashboardAuthoring: { uiObservation: extractedValue },
    dashboardFilter: {
      uiObservation: extractedValue, dayDatetimeObservation: extractedValue,
      costNumberObservation: extractedValue, datePickerUiObservation: extractedValue,
      datePickerValueObservation: extractedValue,
    },
    dashboardGrids: {
      first: { datetimeObservation: extractedValue, numberObservation: extractedValue },
      second: { datetimeObservation: extractedValue },
    },
    reportView: {
      uiObservation: extractedValue, gridDateObservation: extractedValue,
      gridNumberObservation: extractedValue,
    },
    reportAuthoring: {
      editorUiObservation: extractedValue, filterPanelUiObservation: extractedValue,
      filterPanelNumberObservation: extractedValue, formatPanelUiObservation: extractedValue,
      themePanelUiObservation: extractedValue,
    },
    reportPrompt: {
      uiObservation: extractedValue, datetimeObservation: extractedValue,
      numberObservation: extractedValue,
    },
    reportResult: { gridDateObservation: extractedValue, gridNumberObservation: extractedValue },
    libraryBlades: {
      favoriteUiObservation: extractedValue, recentUiObservation: extractedValue,
      snapshotsUiObservation: extractedValue, bookmarksUiObservation: extractedValue,
      insightsUiObservation: extractedValue, subscriptionsUiObservation: extractedValue,
      cardsUiObservation: extractedValue, browseFoldersUiObservation: extractedValue,
    },
    libraryToolbar: {
      dashboardUiObservation: extractedValue, bookmarkListUiObservation: extractedValue,
      bookmarkDatetimeObservation: extractedValue, shareListUiObservation: extractedValue,
    },
    returnedToLibraryHome: extractedValue,
  }
}

function pathsFor(outputDir) {
  const screenshots = resolve(outputDir, 'screenshots')
  const names = [
    'library-home', 'dashboard-entry', 'dashboard-authoring', 'dashboard-filter-panel',
    'dashboard-date-picker', 'report-view', 'report-authoring', 'report-filter-panel',
    'report-format-panel', 'report-theme-panel', 'report-prompt-dialog', 'report-result-grid',
    'library-returned', 'library-favorite', 'library-recent', 'library-snapshots',
    'library-bookmarks', 'library-insights', 'library-subscriptions', 'library-cards',
    'library-browse-folders', 'bookmark-share-dashboard', 'toolbar-bookmark-list',
    'toolbar-share-list', 'library-final',
  ]
  return {
    inputs: resolve(outputDir, 'inputs.json'),
    extracted: resolve(outputDir, 'extracted-output.json'),
    validation: resolve(outputDir, 'validation.json'),
    report: resolve(outputDir, 'report.md'),
    screenshots,
    snapshotMap: Object.fromEntries(names.map((name, index) => [
      name, resolve(screenshots, `${String(index + 1).padStart(2, '0')}-${name}.png`),
    ])),
  }
}

function browserSettings(locale, headless, playwrightConfigPath) {
  return {
    headless,
    sessionName: `locale-s2-${locale.locale.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    configPath: playwrightConfigPath,
  }
}

function localeTask({ locale, objects, outputDir, headless, runDate, playwrightConfigPath }) {
  const paths = pathsFor(outputDir)
  const inputs = {
    numberValue: '{{numberValue}}',
    datetimeValue: '{{datetimeValue}}',
    datetimeValue2: '{{datetimeValue2}}',
  }
  const browserPrompt = buildScenario2BrowserPrompt({
    locale, objects, inputs, outputDir,
    browser: browserSettings(locale, headless, playwrightConfigPath),
  })
  const validatorPrompt = buildScenario2ValidatorPrompt({
    locale, expected: objects.expected, extracted: extractedPlaceholders(),
    snapshotPaths: paths.snapshotMap,
  })
  const reportPrompt = buildScenario2ReportPrompt({
    locale, objects, paths, runDate, browserMode: headless ? 'Headless On' : 'Headless Off',
  })
  return `## Locale Scenario 2: ${locale.locale} (${locale.language})

### Phase 1 — Generate locale-correct input values
${buildInputPrompt(locale)}
Write the JSON result to ${paths.inputs}.

### Phase 2 — Browser execution
Read ${paths.inputs}; replace all input placeholders below with its actual values.
${browserPrompt}

### Phase 3 — Validation
Read ${paths.extracted}; replace all extracted-output placeholders below with actual values.
${validatorPrompt}
Write the JSON result to ${paths.validation}.

### Phase 4 — Per-locale report
${reportPrompt}`
}

function localePlan({ locale, objects, base, headless, runDate, playwrightConfigPath }) {
  const outputDir = resolve(base, locale.locale)
  return {
    outputDir,
    result: {
      locale: locale.locale, language: locale.language, passed: null,
      reportPath: resolve(outputDir, 'report.md'),
    },
    request: buildDispatchRequest({
      agentName: 'locale-playwright-runner',
      args: {
        task: localeTask({ locale, objects, outputDir, headless, runDate, playwrightConfigPath }),
        label: `locale-test-scenario2-${locale.locale}`,
        mode: 'run', runtime: 'subagent', output_file: `scenario2-${locale.locale}.txt`,
      },
    }),
  }
}

export function buildScenario2RunManifest({ locales, objects, base, headless, runDate, playwrightConfigPath }) {
  const plans = locales.map(locale => localePlan({
    locale, objects, base, headless, runDate, playwrightConfigPath,
  }))
  const summaryRequest = buildDispatchRequest({
    agentName: 'locale-summary-generator',
    args: {
      task: buildScenario2SummaryPrompt({
        localeResults: plans.map(({ result }) => result), objects, outputDir: base,
      }),
      label: 'locale-test-scenario2-summary', mode: 'run', runtime: 'subagent',
      output_file: 'scenario2-summary.txt',
    },
  })
  return {
    outputDirs: plans.map(({ outputDir }) => outputDir),
    manifest: { sequential: true, requests: [...plans.map(({ request }) => request), summaryRequest] },
  }
}
