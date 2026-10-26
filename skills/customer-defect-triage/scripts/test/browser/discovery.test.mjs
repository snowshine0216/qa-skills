import { expect, it } from 'vitest'
import playwrightConfig from '../../../../../playwright.config.mjs'
import vitestConfig from '../../../../../vitest.config.js'

const TRIAGE_BROWSER_SPECS = [
  'skills/customer-defect-triage/scripts/test/browser/customer-defect-triage.spec.mjs',
  'skills/customer-defect-triage/scripts/test/browser/T4-stateful.spec.mjs',
]

it('keeps triage Playwright specs out of Vitest and registers them with chromium', () => {
  const excluded = vitestConfig.test.exclude
  const chromium = playwrightConfig.projects.find(({ name }) => name === 'chromium')

  for (const spec of TRIAGE_BROWSER_SPECS) {
    expect(excluded, `${spec} must be excluded from Vitest`).toContain(spec)
    expect(chromium.testMatch, `${spec} must run under Chromium`).toContain(spec)
  }
})
