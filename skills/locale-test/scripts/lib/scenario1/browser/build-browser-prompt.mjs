import { cleanupSection } from './sections/cleanup.mjs'
import { initialPromptSection } from './sections/initial-prompt.mjs'
import { resultsSection } from './sections/results.mjs'
import { serverErrorSection } from './sections/server-error.mjs'
import { startSection } from './sections/start.mjs'

/** Pure: build the Playwright execution prompt for one Scenario 1 locale. */
export function buildBrowserPrompt({ locale, dashboard, inputs, outputDir, browser = {} }) {
  const sessionName = browser.sessionName ?? `locale-s1-${locale.locale.toLowerCase()}`
  const configPath = browser.configPath ?? '<absolute skills/locale-test/playwright.config.json>'
  const context = {
    locale,
    dashboard,
    inputs,
    outputDir,
    configPath,
    sessionName,
    pw: `playwright-cli -s=${sessionName}`,
  }
  return [
    startSection(context),
    initialPromptSection(context),
    resultsSection(context),
    serverErrorSection(context),
    cleanupSection(context),
  ].join('\n\n')
}
