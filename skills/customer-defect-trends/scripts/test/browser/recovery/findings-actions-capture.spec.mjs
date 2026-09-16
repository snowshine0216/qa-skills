import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { attachStage6Capture } from './stage6-capture-helpers.mjs'
import { startPersistedServer } from './persisted-server.mjs'

const mode = process.env.CDT_RECOVERY_CAPTURE_MODE ?? 'candidate-isolated'
const declaredTarget = process.env.CDT_RECOVERY_TARGET_URL
let harness
let fixtureRoot
let targetUrl

async function selectedApi(page) {
  return page.evaluate(async () => {
    const manager = await fetch('/api/manager?release=25.12').then((response) => response.json())
    return fetch(`/api/investigation?release=25.12&bundleVersion=${manager.bundleVersion}`)
      .then((response) => response.json())
  })
}

test.beforeAll(async () => {
  if (mode === 'live') {
    targetUrl = declaredTarget
    return
  }
  fixtureRoot = await mkdtemp(join(tmpdir(), 'cdt-stage6-capture-'))
  const parsed = new URL(declaredTarget ?? 'http://127.0.0.1:0/?view=origins')
  harness = await startPersistedServer({
    outputRoot: fixtureRoot,
    host: parsed.hostname,
    port: Number(parsed.port || 0),
    seedInvestigation: true,
    seedApplicability: true,
    seedFindings: true,
    findingsVariant: 'complete',
  })
  targetUrl = `${harness.url}${parsed.pathname}${parsed.search}`
})

test.afterAll(async () => {
  await harness?.close()
  if (fixtureRoot) await rm(fixtureRoot, { recursive: true, force: true })
})

test('S6-FINDINGS-ACTIONS-LIVE', async ({ page }, testInfo) => {
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-claim-kind="source-observation"]')).toContainText('6 / 67')
  const api = await selectedApi(page)
  expect(api.sourceObservations).not.toEqual([])
  await attachStage6Capture({
    page,
    testInfo,
    journeyId: 'S6-FINDINGS-ACTIONS-LIVE',
    synthetic: false,
    mode,
    api,
    targetUrl,
  })
})

test('S6-SYNTHETIC-LIFECYCLE', async ({ page }, testInfo) => {
  test.skip(mode === 'live', 'synthetic lifecycle is candidate-isolated only')
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' })
  const mechanism = page.locator('[data-claim-kind="case-mechanism"]', { hasText: 'SYNTHETIC' })
  await expect(mechanism).toContainText('SYNTHETIC')
  const action = page.locator('[data-action-id="action-synthetic-s6"]')
  await expect(action).toHaveAttribute('data-action-state', 'implemented')
  await expect(action).toHaveAttribute('data-verification-status', 'unverified')
  await expect(action).toHaveAttribute('data-trial-status', 'active')
  await expect(action).toHaveAttribute('data-effectiveness', 'not-evaluable')
  const api = await selectedApi(page)
  expect(api.caseMechanisms.some((row) => row.synthetic === true)).toBe(true)
  await attachStage6Capture({
    page,
    testInfo,
    journeyId: 'S6-SYNTHETIC-LIFECYCLE',
    synthetic: true,
    mode,
    api,
    targetUrl,
  })
})
