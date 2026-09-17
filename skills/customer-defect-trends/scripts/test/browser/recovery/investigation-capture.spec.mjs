import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'
import {
  captureHierarchy, captureInvestigationLayout, capturePilotLinks, captureServedAssets,
  fetchQueueAndCases, frozenFutureLayout, isolatedCaptureShouldAttach, jsonGet,
  openInvestigationFromStart, readIndexLedgers,
} from './stage3-capture-helpers.mjs'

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

const attachHtml = async (page, testInfo) => {
  const path = testInfo.outputPath('reviewed.html')
  await writeFile(path, await page.content())
  await testInfo.attach('reviewed-html', { path, contentType: 'text/html' })
}

const observedActions = names => names.map(action => ({ action, result: 'observed' }))

test.beforeAll(async () => {
  const target = requestedTarget()
  if (captureMode() === 'live') { targetUrl = target.href; return }
  if (await isolatedCaptureShouldAttach({ mode: captureMode(), targetUrl: target.href })) {
    targetUrl = target.href
    return
  }
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-stage3-'))
  harness = await startPersistedServer({
    outputRoot, host: target.hostname, port: Number(target.port), seedInvestigation: true,
  })
  expect(new URL(harness.url).href).toBe(target.href)
  targetUrl = harness.url
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('S3-INVESTIGATION-PARITY', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  const opened = await openInvestigationFromStart(page, targetUrl)
  const manager = await jsonGet(page, '/api/manager')
  const hierarchy = await captureHierarchy(page)
  const fetched = await fetchQueueAndCases(page)
  const assets = await captureServedAssets(page, targetUrl)
  const evidence = {
    schema: 'cdt-stage3-journey/v1', journeyId: `S3-INVESTIGATION-PARITY@${testInfo.project.name}`,
    actions: observedActions(['open-declared-url', 'open-origins', 'select-report-build-25.12',
      'open-investigation', 'inspect-hierarchy']),
    primaryDeepLinked: opened.primaryDeepLinked, hierarchy,
    layout: await captureInvestigationLayout(page, testInfo), servedAssets: assets,
    referenceComparison: { ...(await frozenFutureLayout()), currentProductionC: true, hierarchy },
    casePins: fetched.casePins, packetBodyDigests: fetched.packetBodyDigests,
    queue: { context: fetched.queue.context, keys: (fetched.queue.rows ?? []).map(row => row.caseKey) },
    pilotAcquisition: readIndexLedgers(process.env.CDT_RECOVERY_IDENTITY),
  }
  await attachHtml(page, testInfo)
  await attachJson(testInfo, 'manager-api', manager)
  await attachJson(testInfo, 'queue-api', fetched.queue)
  await attachJson(testInfo, 'case-api', fetched.packets)
  await attachJson(testInfo, 'served-identity', {
    staticSha: assets.index.sha256, candidateRevision: process.env.CDT_RECOVERY_CANDIDATE_REVISION
      ?? assets.index.sha256, source: 'http-get', url: targetUrl,
  })
  await attachJson(testInfo, 'served-assets', assets)
  await attachJson(testInfo, 'packet-bodies', fetched.packetBodyDigests)
  await attachJson(testInfo, 'acquisition-ledgers', evidence.pilotAcquisition)
  await attachJson(testInfo, 'journey-evidence', evidence)
  await page.screenshot({ path: testInfo.outputPath('investigation-parity.png'), fullPage: true })
})

test('S3-PILOT-LINKS', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  const opened = await openInvestigationFromStart(page, targetUrl)
  const manager = await jsonGet(page, '/api/manager')
  const fetched = await fetchQueueAndCases(page)
  const assets = await captureServedAssets(page, targetUrl)
  const pilotLinks = await capturePilotLinks(page, fetched.packets)
  const evidence = {
    schema: 'cdt-stage3-journey/v1', journeyId: `S3-PILOT-LINKS@${testInfo.project.name}`,
    actions: observedActions(['open-declared-url', 'open-origins', 'select-report-build-25.12',
      'open-investigation', 'open-six-pilots']),
    primaryDeepLinked: opened.primaryDeepLinked, hierarchy: await captureHierarchy(page),
    layout: await captureInvestigationLayout(page, testInfo), servedAssets: assets,
    referenceComparison: { ...(await frozenFutureLayout()), currentProductionC: true },
    casePins: fetched.casePins, packetBodyDigests: fetched.packetBodyDigests,
    queue: { context: fetched.queue.context, keys: (fetched.queue.rows ?? []).map(row => row.caseKey) },
    pilotAcquisition: readIndexLedgers(process.env.CDT_RECOVERY_IDENTITY),
    pilotLinks,
  }
  await attachHtml(page, testInfo)
  await attachJson(testInfo, 'manager-api', manager)
  await attachJson(testInfo, 'queue-api', fetched.queue)
  await attachJson(testInfo, 'case-api', fetched.packets)
  await attachJson(testInfo, 'served-identity', {
    staticSha: assets.index.sha256, candidateRevision: process.env.CDT_RECOVERY_CANDIDATE_REVISION
      ?? assets.index.sha256, source: 'http-get', url: targetUrl,
  })
  await attachJson(testInfo, 'served-assets', assets)
  await attachJson(testInfo, 'journey-evidence', evidence)
  await page.screenshot({ path: testInfo.outputPath('pilot-links.png'), fullPage: true })
})
