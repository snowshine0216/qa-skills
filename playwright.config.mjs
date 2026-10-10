import { defineConfig, devices } from '@playwright/test'
import { join } from 'node:path'
import { resolveMainWorktreeRoot } from './lib/env.mjs'
import { installPlaywrightJsonNormalizer } from './skills/customer-defect-triage/scripts/test/browser/normalize-report.mjs'

if (process.env.PLAYWRIGHT_JSON_OUTPUT_FILE) installPlaywrightJsonNormalizer()

const mainRoot = resolveMainWorktreeRoot({ allowFallback: true })
const evidenceRoot = join(mainRoot, 'output', 'playwright', 'knowledge-ops', 'v1')
const parityMatch = '**/designParity.browser.test.mjs'
const triageMatch = '**/customer-defect-triage/scripts/test/browser/**'
const trendsMatch = '**/customer-defect-trends/scripts/test/browser/**'

const chromiumProject = (name, viewport, theme) => ({
  name,
  testMatch: parityMatch,
  metadata: { matrixId: name, theme },
  use: { ...devices['Desktop Chrome'], viewport },
})

const browserProject = (name, browserName, viewport) => ({
  name,
  testMatch: parityMatch,
  metadata: { matrixId: name, theme: 'dark' },
  use: { browserName, viewport },
})

export default defineConfig({
  testDir: '.',
  outputDir: join(evidenceRoot, 'test-results'),
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['./tools/knowledge-dashboard/test/browser/knowledgeOpsReporter.mjs', { outputRoot: evidenceRoot }]],
  use: { reducedMotion: 'reduce', screenshot: 'only-on-failure', trace: 'on-first-retry' },
  projects: [
    { name: 'compatibility', testIgnore: [parityMatch, triageMatch, trendsMatch], use: { ...devices['Desktop Chrome'] } },
    {
      name: 'chromium',
      testDir: '.',
      testMatch: [
        'skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs',
        'skills/customer-defect-triage/scripts/test/browser/T4-stateful.spec.mjs',
        'skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs',
        'skills/customer-defect-trends/scripts/test/browser/release-switch-race.spec.mjs',
      ],
      outputDir: 'output/playwright/customer-defect-triage',
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'], screenshot: 'off', trace: 'off', video: 'off' },
    },
    chromiumProject('MX-01', { width: 1440, height: 900 }, 'dark'),
    chromiumProject('MX-02', { width: 1440, height: 900 }, 'light'),
    chromiumProject('MX-03', { width: 768, height: 1000 }, 'dark'),
    chromiumProject('MX-04', { width: 390, height: 844 }, 'dark'),
    chromiumProject('MX-05', { width: 390, height: 844 }, 'light'),
    browserProject('MX-06', 'firefox', { width: 1440, height: 900 }),
    browserProject('MX-07', 'firefox', { width: 390, height: 844 }),
    browserProject('MX-08', 'webkit', { width: 1440, height: 900 }),
    browserProject('MX-09', 'webkit', { width: 390, height: 844 }),
  ],
})
