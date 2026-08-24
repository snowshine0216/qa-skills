// skills/locale-test/scripts/run.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildDispatchRequest } from '../../../lib/dispatchEnvelope.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { resolveMainRepoRoot } from '../../../lib/run-trace/paths.mjs'
import { buildInputPrompt } from './lib/build-input-prompt.mjs'
import { buildBrowserPrompt } from './lib/build-browser-prompt.mjs'
import { buildValidatorPrompt } from './lib/build-validator-prompt.mjs'
import { buildSummaryPrompt } from './lib/build-summary-prompt.mjs'
import { parseScenario1Options, selectScenario1Locales } from './lib/scenario1/options.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const DEFAULT_CONFIG_PATH = resolve(SCRIPT_DIR, '../locales.config.json')
const PLAYWRIGHT_CONFIG_PATH = resolve(SCRIPT_DIR, '../playwright.config.json')

function scenario1SessionName(locale) {
  return `locale-s1-${locale.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
}

function makeRunTimestamp() {
  const now = new Date()
  const pad = (n, w = 2) => String(n).padStart(w, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}-scenario1`
}

function loadConfig(configPath) {
  return JSON.parse(readFileSync(configPath, 'utf8'))
}

function createLocaleDir(outputBase, locale) {
  const dir = resolve(outputBase, locale)
  mkdirSync(resolve(dir, 'screenshots'), { recursive: true })
  return dir
}

function resolveOutputBase(options, env) {
  const runTimestamp = makeRunTimestamp()
  if (options.outputRoot) return resolve(options.outputRoot, runTimestamp)
  const mainRoot = resolveMainRepoRoot({ env })
  return resolveAuthoritativeOutputPath(mainRoot, 'locale-test', runTimestamp)
}

function usage() {
  return 'Usage: run.sh [--locale CODE] [--config ABS] [--output-root ABS] [--help]'
}

function buildSpawnManifest({ localeRequests, summaryRequest }) {
  return {
    sequential: true,
    requests: [
      ...localeRequests,
      summaryRequest,
    ],
  }
}

export function main(args = process.argv.slice(2), env = process.env) {
  const options = parseScenario1Options(args, env)
  if (options.help) return console.log(usage())
  const config = loadConfig(options.configPath ?? DEFAULT_CONFIG_PATH)
  const locales = selectScenario1Locales(config.locales, options.locale)
  const outputBase = resolveOutputBase(options, env)
  mkdirSync(outputBase, { recursive: true })

  const localeResults = []
  const localeRequests = []

  for (const localeEntry of locales) {
    const outputDir = createLocaleDir(outputBase, localeEntry.locale)
    const runDate = new Date().toISOString()

    const inputOutputFile = resolve(outputDir, 'inputs.json')
    const extractedOutputFile = resolve(outputDir, 'extracted-output.json')
    const validationOutputFile = resolve(outputDir, 'validation.json')
    const reportFile = resolve(outputDir, 'report.md')

    const screenshotDir = resolve(outputDir, 'screenshots')

    const inputPrompt = buildInputPrompt(localeEntry)

    const browserPromptTemplate = buildBrowserPrompt({
      locale: localeEntry,
      dashboard: config.dashboard,
      inputs: { numberValue: '{{numberValue}}', datetimeValue: '{{datetimeValue}}', datetimeValue2: '{{datetimeValue2}}' },
      outputDir,
      browser: {
        sessionName: scenario1SessionName(localeEntry.locale),
        configPath: PLAYWRIGHT_CONFIG_PATH,
      },
    })

    const validatorPromptTemplate = buildValidatorPrompt({
      locale: localeEntry,
      inputs: { numberValue: '{{numberValue}}', datetimeValue: '{{datetimeValue}}', datetimeValue2: '{{datetimeValue2}}' },
      extracted: {
        libraryHomeLanguageObservation: '{{from extracted-output.json}}',
        libraryHomeDatetimeObservation: '{{from extracted-output.json}}',
        prompt3ElementListFormat: '{{from extracted-output.json}}',
        filterPanelDateObservation: '{{from extracted-output.json}}',
        resultGridDateFormat: '{{from extracted-output.json}}',
        resultGridNumberFormat: '{{from extracted-output.json}}',
        firstRowDate: '{{from extracted-output.json}}',
        firstRowCost: '{{from extracted-output.json}}',
        grid2FirstRowDate: '{{from extracted-output.json}}',
        repromptCompleted: '{{from extracted-output.json}}',
        repromptFirstRowDate: '{{from extracted-output.json}}',
        repromptFirstRowCost: '{{from extracted-output.json}}',
        serverErrorMessage: '{{from extracted-output.json}}',
        showDetailsLabel: '{{from extracted-output.json}}',
        uiStrings: {
          libraryHome: {
            pageHeading: '{{from extracted-output.json}}',
            sidebarButton: '{{from extracted-output.json}}',
            sortButton: '{{from extracted-output.json}}',
            createButton: '{{from extracted-output.json}}',
            favoritesHeading: '{{from extracted-output.json}}',
            homeHeading: '{{from extracted-output.json}}',
            viewedLabel: '{{from extracted-output.json}}',
          },
          promptDialog: {
            dialogTitle: '{{from extracted-output.json}}',
            indexLabel: '{{from extracted-output.json}}',
            applyButton: '{{from extracted-output.json}}',
            cancelButton: '{{from extracted-output.json}}',
            viewSummaryLabel: '{{from extracted-output.json}}',
            availableLabel: '{{from extracted-output.json}}',
            selectedLabel: '{{from extracted-output.json}}',
            matchCaseLabel: '{{from extracted-output.json}}',
            operatorLabel: '{{from extracted-output.json}}',
          },
          dashboardPage: {
            filtersLabel: '{{from extracted-output.json}}',
            filterPanelTitle: '{{from extracted-output.json}}',
            addFiltersButton: '{{from extracted-output.json}}',
            clearAllButton: '{{from extracted-output.json}}',
            filterQualifier: '{{from extracted-output.json}}',
            repromptButton: '{{from extracted-output.json}}',
            viewAllLink: '{{from extracted-output.json}}',
          },
        },
      },
      snapshotPaths: {
        libraryHome: resolve(screenshotDir, '01-library-home.png'),
        promptEmpty: resolve(screenshotDir, '02-prompt-empty.png'),
        prompt3List: resolve(screenshotDir, '02b-prompt3-list.png'),
        promptFilled: resolve(screenshotDir, '03-prompt-filled.png'),
        resultFull: resolve(screenshotDir, '04-result-full.png'),
        resultCloseup: resolve(screenshotDir, '05-result-closeup.png'),
        repromptFilled: resolve(screenshotDir, '06-reprompt-filled.png'),
        repromptResult: resolve(screenshotDir, '07-reprompt-result.png'),
      },
    })

    const fullLocaleTask = `## Locale: ${localeEntry.locale} (${localeEntry.language})

### Phase 1 — Generate locale-correct input values
${inputPrompt}
Write the JSON result to: ${inputOutputFile}

### Phase 2 — Run browser automation
Read the inputs from ${inputOutputFile}, then execute the browser steps below.
Replace {{numberValue}}, {{datetimeValue}}, {{datetimeValue2}} with the actual values from ${inputOutputFile}.

${browserPromptTemplate}

### Phase 3 — Validate output
Read ${extractedOutputFile}, then validate the output.
Replace all {{from extracted-output.json}} placeholders with the actual values from ${extractedOutputFile}.

${validatorPromptTemplate}
Write the JSON result to: ${validationOutputFile}

### Phase 4 — Write per-locale report
Read ${validationOutputFile} and ${inputOutputFile}, then write a Markdown report to: ${reportFile}

The report must include:
- Header: locale ${localeEntry.locale} (${localeEntry.language}), run date ${runDate}, user ${localeEntry.user}, dashboard ${config.dashboard.name}
- Result: PASSED or FAILED (from validation.json passed field)
- Section 1: Library Home Page — language + datetime check result + link to screenshots/01-library-home.png
- Section 2: Prompt Dialog — language check result + link to screenshots/02-prompt-empty.png
- Section 3: Prompt Inputs table — Number/Datetime rows with value entered and format expected
- Section 4: Dashboard Output — links to screenshots/04-result-full.png and screenshots/05-result-closeup.png
- Section 4b: Reprompt — link to screenshots/06-reprompt-filled.png and screenshots/07-reprompt-result.png
- Section 5: Output Validation table — all checks from validation.json with name/status/detail columns
- Section 6: Findings — list from validation.json findings array (or "_None_" if empty)
`

    localeRequests.push(buildDispatchRequest({
      args: {
        task: fullLocaleTask,
        label: `locale-test-${localeEntry.locale}`,
        mode: 'run',
        runtime: 'subagent',
        output_file: `locale-${localeEntry.locale}.txt`,
        agentName: 'locale-playwright-runner',
      },
    }))

    localeResults.push({
      locale: localeEntry.locale,
      language: localeEntry.language,
      passed: null,
      reportPath: reportFile,
    })
  }

  const summaryPrompt = buildSummaryPrompt({
    localeResults,
    dashboard: config.dashboard,
    outputDir: outputBase,
  })

  const summaryRequest = buildDispatchRequest({
    args: {
      task: summaryPrompt,
      label: 'locale-test-summary',
      mode: 'run',
      runtime: 'subagent',
      output_file: 'summary.txt',
      agentName: 'locale-summary-generator',
    },
  })

  const manifest = buildSpawnManifest({ localeRequests, summaryRequest })
  const manifestPath = resolve(outputBase, 'spawn_manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

  console.log(`[locale-test] Config loaded: ${locales.length} locales`)
  console.log(`[locale-test] Output dir: ${outputBase}`)
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main() } catch (error) {
    console.error(`[locale-test] Error: ${error.message}`)
    process.exitCode = 1
  }
}
