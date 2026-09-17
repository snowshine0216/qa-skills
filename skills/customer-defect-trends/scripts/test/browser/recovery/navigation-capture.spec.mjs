import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'
import {
  captureLayout, captureOriginJourney, captureServedAssets, captureStatisticsJourney,
  frozenFutureLayout, jsonGet,
} from './stage2-capture-helpers.mjs'

const captureMode = () => process.env.CDT_RECOVERY_CAPTURE_MODE ?? 'candidate-isolated'
let harness
let outputRoot
let targetUrl

const requestedTarget = () => {
  const value = process.env.CDT_RECOVERY_TARGET_URL
  if (!value) throw new Error('CDT_RECOVERY_TARGET_URL must name the capture URL')
  const target = new URL(value)
  const local = ['127.0.0.1', 'localhost'].includes(target.hostname)
  if (!local || !target.port || target.pathname !== '/' || target.search || target.hash) {
    throw new Error(`invalid capture URL: ${value}`)
  }
  if (captureMode() !== 'live' && target.port === '4320') {
    throw new Error('candidate-isolated capture must not bind the live port')
  }
  return target
}

const attachJson = async (testInfo, name, value) => {
  const path = testInfo.outputPath(`${name}.json`)
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
  await testInfo.attach(name, { path, contentType: 'application/json' })
}

const attachHtml = async (page, testInfo, name) => {
  const path = testInfo.outputPath(`${name}.html`)
  await writeFile(path, await page.content())
  await testInfo.attach('reviewed-html', { path, contentType: 'text/html' })
}

const attachCommon = async (testInfo, { manager, origins, assets, evidence }) => {
  await attachJson(testInfo, 'manager-api', manager)
  await attachJson(testInfo, 'origins-context', origins)
  await attachJson(testInfo, 'served-identity', {
    staticSha: assets.index.sha256, source: 'http-get', url: targetUrl,
  })
  await attachJson(testInfo, 'served-assets', assets)
  await attachJson(testInfo, 'future-layout-reference', evidence.futureLayout)
  await attachJson(testInfo, 'journey-evidence', evidence)
}

const observedActions = names => names.map(action => ({ action, result: 'observed' }))

test.beforeAll(async () => {
  const target = requestedTarget()
  if (captureMode() === 'live') { targetUrl = target.href; return }
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-stage2-'))
  harness = await startPersistedServer({
    outputRoot, host: target.hostname, port: Number(target.port), seedOrigins: true,
  })
  expect(new URL(harness.url).href).toBe(target.href)
  targetUrl = harness.url
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('S2-NAVIGATION-PARITY', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  const manager = await jsonGet(page, '/api/manager')
  const journey = await captureStatisticsJourney(page)
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await page.locator('[data-report-build-choice="25.12"]').click()
  const origins = await jsonGet(page, '/api/origins?reportBuild=25.12')
  const assets = await captureServedAssets(page, targetUrl)
  const evidence = {
    schema: 'cdt-stage2-journey/v1', journeyId: `S2-NAVIGATION-PARITY@${testInfo.project.name}`,
    actions: observedActions(['open-statistics', 'select-regression', 'open-statistics-drawer',
      'keyboard-open-origins', 'open-released-changes', 'open-investigation',
      'return-statistics', 'browser-back', 'browser-forward', 'inspect-origin-layout']),
    ...journey, layout: await captureLayout(page, testInfo), servedAssets: assets,
    futureLayout: await frozenFutureLayout(),
  }
  await attachHtml(page, testInfo, 'navigation-parity')
  await attachCommon(testInfo, { manager, origins, assets, evidence })
  await page.screenshot({ path: testInfo.outputPath('navigation-parity.png'), fullPage: true })
})

test('S2-ORIGIN-MEMBERS', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' })
  const manager = await jsonGet(page, '/api/manager')
  const assets = await captureServedAssets(page, targetUrl)
  const observed = await captureOriginJourney(page, testInfo)
  const evidence = {
    schema: 'cdt-stage2-journey/v1', journeyId: `S2-ORIGIN-MEMBERS@${testInfo.project.name}`,
    actions: observedActions(['select-report-build-25.12', 'switch-feature-25.11', 'inspect-feature-25.11',
      'switch-feature-25.12', 'inspect-feature-25.12', 'open-earlier-bucket',
      'open-unknown-bucket', 'select-matrix-cell', 'open-member-case', 'observe-dossier-not-collected']),
    origins: observed.claim, buckets: observed.buckets, matrix: observed.matrix,
    dossier: observed.dossier, drawer: observed.drawer, layout: observed.layout, servedAssets: assets,
    futureLayout: await frozenFutureLayout(),
  }
  await attachHtml(page, testInfo, 'origin-members')
  await attachCommon(testInfo, { manager, origins: observed.origins, assets, evidence })
  await attachJson(testInfo, 'manager-feature-25.11', observed.manager11)
  await attachJson(testInfo, 'manager-feature-25.12', observed.manager12)
  await attachJson(testInfo, 'members-earlier-api', observed.api.earlier)
  await attachJson(testInfo, 'members-unknown-api', observed.api.unknown)
  await attachJson(testInfo, 'members-matrix-api', observed.api.matrix)
  await attachJson(testInfo, 'origin-members', observed.api.matrix)
  await page.screenshot({ path: testInfo.outputPath('origin-members.png'), fullPage: true })
})
