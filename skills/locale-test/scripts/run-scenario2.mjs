import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDotenv, mergeConfig, resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { resolveAuthoritativeOutputPath } from '../../../lib/output.mjs'
import { buildInputPrompt } from './lib/build-input-prompt.mjs'
import { buildScenario2BrowserPrompt } from './lib/build-scenario2-browser-prompt.mjs'
import { buildScenario2ReportPrompt } from './lib/build-scenario2-report-prompt.mjs'
import { buildScenario2SummaryPrompt } from './lib/build-scenario2-summary-prompt.mjs'
import { buildScenario2ValidatorPrompt } from './lib/build-scenario2-validator-prompt.mjs'
import {
  applyScenario2LocaleOverrides,
  parseScenario2Options,
  selectScenario2Locales,
} from './lib/scenario2-options.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const defaultConfigPath = resolve(scriptDir, '../locales.config.json')
const playwrightConfigPath = resolve(scriptDir, '../playwright.config.json')

function timestamp(date = new Date()) {
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-scenario2`
}

function outputBase(options) {
  if (options.outputRoot) {
    if (!isAbsolute(options.outputRoot)) throw new Error('--output-root must be an absolute path')
    return resolve(options.outputRoot, timestamp())
  }
  return resolveAuthoritativeOutputPath(resolveMainWorktreeRoot(), 'locale-test', timestamp())
}

function extractedPlaceholders() {
  const value = '{{from extracted-output.json}}'
  return {
    libraryHome: { uiObservation: value },
    dashboardAuthoring: { uiObservation: value },
    dashboardFilter: { uiObservation: value, dayDatetimeObservation: value, costNumberObservation: value, datePickerUiObservation: value, datePickerValueObservation: value },
    dashboardGrids: {
      first: { datetimeObservation: value, numberObservation: value },
      second: { datetimeObservation: value },
    },
    reportView: { uiObservation: value, gridDateObservation: value, gridNumberObservation: value },
    reportAuthoring: {
      editorUiObservation: value, filterPanelUiObservation: value,
      filterPanelDatetimeObservation: value, filterPanelNumberObservation: value,
      formatPanelUiObservation: value, themePanelUiObservation: value,
    },
    reportPrompt: { uiObservation: value, datetimeObservation: value, numberObservation: value },
    reportResult: { gridDateObservation: value, gridNumberObservation: value },
    libraryBlades: {
      favoriteUiObservation: value, recentUiObservation: value, snapshotsUiObservation: value,
      bookmarksUiObservation: value, insightsUiObservation: value, subscriptionsUiObservation: value,
      cardsUiObservation: value, browseFoldersUiObservation: value,
    },
    libraryToolbar: {
      dashboardUiObservation: value, bookmarkListUiObservation: value,
      bookmarkDatetimeObservation: value, shareListUiObservation: value,
    },
    returnedToLibraryHome: value,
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
    snapshotMap: Object.fromEntries(names.map((name, index) => [name, resolve(screenshots, `${String(index + 1).padStart(2, '0')}-${name}.png`)])),
  }
}

function browserSettings(locale, headless) {
  return {
    headless,
    sessionName: `locale-s2-${locale.locale.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    configPath: playwrightConfigPath,
  }
}

function localeTask({ locale, objects, outputDir, headless }) {
  const paths = pathsFor(outputDir)
  const inputs = { numberValue: '{{numberValue}}', datetimeValue: '{{datetimeValue}}', datetimeValue2: '{{datetimeValue2}}' }
  const browser = browserSettings(locale, headless)
  const browserPrompt = buildScenario2BrowserPrompt({ locale, objects, inputs, outputDir, browser })
  const validatorPrompt = buildScenario2ValidatorPrompt({ locale, expected: objects.expected, extracted: extractedPlaceholders(), snapshotPaths: paths.snapshotMap })
  const reportPrompt = buildScenario2ReportPrompt({
    locale, objects, paths, runDate: new Date().toISOString(),
    browserMode: headless ? 'Headless On' : 'Headless Off',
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

function localeRequest({ locale, objects, base, headless }) {
  const outputDir = resolve(base, locale.locale)
  mkdirSync(resolve(outputDir, 'screenshots'), { recursive: true })
  return {
    result: { locale: locale.locale, language: locale.language, passed: null, reportPath: resolve(outputDir, 'report.md') },
    request: { openclaw: { args: {
      task: localeTask({ locale, objects, outputDir, headless }),
      label: `locale-test-scenario2-${locale.locale}`, mode: 'run', runtime: 'subagent',
      output_file: `scenario2-${locale.locale}.txt`, agentName: 'locale-playwright-runner',
    } } },
  }
}

function summaryRequest(results, objects, base) {
  return { openclaw: { args: {
    task: buildScenario2SummaryPrompt({ localeResults: results, objects, outputDir: base }),
    label: 'locale-test-scenario2-summary', mode: 'run', runtime: 'subagent',
    output_file: 'scenario2-summary.txt', agentName: 'locale-summary-generator',
  } } }
}

function usage() {
  return `Usage: run-scenario2.sh [--locale CODE] [--config PATH] [--output-root PATH] [--headed|--headless]\n       [--user USER --pass PASS --url URL]`
}

function runtimeEnvironment(args, env) {
  const cliOptions = parseScenario2Options(args, env)
  if (cliOptions.help) return env
  try {
    return mergeConfig(env, loadDotenv())
  } catch (error) {
    const managedCheckout = String(error?.message || error).includes('MAIN_ROOT_MANAGED_CHECKOUT')
    if (managedCheckout && cliOptions.outputRoot) return env
    throw error
  }
}

export function main(args = process.argv.slice(2), env = process.env) {
  const options = parseScenario2Options(args, runtimeEnvironment(args, env))
  if (options.help) return console.log(usage())
  const configPath = options.configPath ?? defaultConfigPath
  const config = JSON.parse(readFileSync(configPath, 'utf8'))
  if (!config.scenario2?.expected) throw new Error('Missing scenario2.expected configuration')
  if (!config.scenario2?.libraryToolbar?.name) throw new Error('Missing scenario2.libraryToolbar.name configuration')
  const selected = selectScenario2Locales(config.locales, options.locale)
  const locales = applyScenario2LocaleOverrides(selected, options)
  const base = outputBase(options)
  mkdirSync(base, { recursive: true })
  const items = locales.map(locale => localeRequest({ locale, objects: config.scenario2, base, headless: options.headless }))
  const manifest = { sequential: true, requests: [...items.map(item => item.request), summaryRequest(items.map(item => item.result), config.scenario2, base)] }
  const manifestPath = resolve(base, 'spawn_manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))
  console.log(`[locale-test scenario2] Locales: ${locales.map(locale => locale.locale).join(', ')}`)
  console.log(`[locale-test scenario2] Browser mode: ${options.headless ? 'Headless On' : 'Headless Off'}`)
  console.log(`[locale-test scenario2] Output dir: ${base}`)
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main() } catch (error) {
    console.error(`[locale-test scenario2] Error: ${error.message}`)
    process.exitCode = 1
  }
}
