import { expect, it } from 'vitest'
import playwrightConfig from '../../../../../playwright.config.mjs'
import vitestConfig from '../../../../../vitest.config.js'

const TRIAGE_BROWSER_SPECS = [
  'skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs',
  'skills/customer-defect-triage/scripts/test/browser/T4-stateful.spec.mjs',
  'skills/customer-defect-trends/scripts/test/browser/customer-defect-trends.spec.mjs',
  'skills/customer-defect-trends/scripts/test/browser/release-switch-race.spec.mjs',
]

it('keeps triage Playwright specs out of Vitest and registers them with chromium', () => {
  const excluded = vitestConfig.test.exclude
  const chromium = playwrightConfig.projects.find(({ name }) => name === 'chromium')

  expect(excluded).toContain(TRIAGE_BROWSER_SPECS[1])
  expect(chromium.testMatch).toEqual(expect.arrayContaining(TRIAGE_BROWSER_SPECS))
})
