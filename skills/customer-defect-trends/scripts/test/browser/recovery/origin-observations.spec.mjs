import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'

let harness
let outputRoot

test.beforeAll(async () => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-origin-observations-'))
  harness = await startPersistedServer({ outputRoot, seedOrigins: true })
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('selected report-build observations use the pinned origin population', async ({ page }) => {
  await page.route('**/api/investigation*', async (route) => route.fulfill({
    json: {
      sourceObservations: [{
        id: 'source-observation:all:earlier-release', status: 'supported-observation',
        scope: { reportBuild: null, origin: 'earlier-release', populationIds: ['WRONG-1'] },
        contributorIds: ['WRONG-1'], unknownIds: [], supportedCount: 8,
        unknownCount: 930, total: 942, knownOrigin: 12, reviewed: 12,
      }],
    },
  }))
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await page.locator('[data-report-build-choice="25.12"]').click()
  await expect(page.locator('[data-origin-population]')).toHaveText('67')
  const observation = page.locator('[data-source-observation]').filter({ hasText: 'Supported 6' })
  await expect(observation).toHaveCount(1)
  await expect(observation.locator('[data-observation-total]')).toHaveText('67')
  await expect(observation).not.toContainText('942')
  await expect(observation.locator('[data-observation-contributor]')).toHaveCount(6)
})
