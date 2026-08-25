import { screenshotCommands } from './commands.mjs'
import { cleanupSection } from './sections/cleanup.mjs'
import { dashboardSection } from './sections/dashboard.mjs'
import { evidenceContractSection } from './sections/evidence.mjs'
import { librarySection } from './sections/library.mjs'
import { reportSection } from './sections/report.mjs'
import { startSection } from './sections/start.mjs'

/** Pure: build the Scenario 2 Playwright browser task for one locale. */
export function buildScenario2BrowserPrompt(params) {
  const screenshots = screenshotCommands(params.browser, params.outputDir)
  const context = { ...params, screenshots }
  return [
    startSection(context),
    evidenceContractSection(context),
    dashboardSection(context),
    reportSection(context),
    librarySection(context),
    cleanupSection(context),
  ].join('\n\n')
}
