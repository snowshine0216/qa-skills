import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'
import {
  captureHierarchy, captureHistoricalDispositions, captureInvestigationLayout, captureMatrixEntry,
  captureServedAssets, fetchQueueAndCases, frozenFutureLayout, isolatedCaptureShouldAttach, jsonGet,
  openCaseMatrix, openInvestigationFromStart, openReleaseMatrix, readFamilyReceipts, readIndexLedgers,
  acquisitionEvidenceOf, testEvidencePinsOf,
} from './stage4-capture-helpers.mjs'

const captureMode = () => process.env.CDT_RECOVERY_CAPTURE_MODE ?? 'candidate-isolated'
let harness
let outputRoot
let targetUrl

const requestedTarget = () => {
  const value = process.env.CDT_RECOVERY_TARGET_URL
  if (!value) throw new Error('CDT_RECOVERY_TARGET_URL must name the capture URL')
  if (!process.env.CDT_RECOVERY_CAPTURE_MODE) throw new Error('CDT_RECOVERY_CAPTURE_MODE must be live or candidate-isolated')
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
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-stage4-'))
  harness = await startPersistedServer({
    outputRoot, host: target.hostname, port: Number(target.port),
    seedInvestigation: true, seedApplicability: true,
  })
  expect(new URL(harness.url).href).toBe(target.href)
  targetUrl = harness.url
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

async function captureShared(page, testInfo) {
  const opened = await openInvestigationFromStart(page, targetUrl)
  const manager = await jsonGet(page, '/api/manager')
  const fetched = await fetchQueueAndCases(page)
  const assets = await captureServedAssets(page, targetUrl)
  const hierarchy = await captureHierarchy(page)
  const layout = await captureInvestigationLayout(page, testInfo)
  expect(fetched.queue.context.featureRelease ?? null).toBeNull()
  expect(fetched.queue.context.bundleVersion ?? null).toBeNull()
  return { opened, manager, fetched, assets, hierarchy, layout }
}

async function attachCapture(page, testInfo, { manager, fetched, assets, evidence }) {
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
}

test('S4-CASE-MATRIX', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const shared = await captureShared(page, testInfo)
  const caseUi = await openCaseMatrix(page)
  const caseEntry = await captureMatrixEntry(page, 'case-entry')
  await attachJson(testInfo, 'matrix-api', caseEntry.raw)
  await page.screenshot({ path: testInfo.outputPath('case-matrix.png'), fullPage: true })
  await page.locator('[data-matrix-close]').click()
  await page.screenshot({ path: testInfo.outputPath('case-later-evidence.png'), fullPage: true })
  const dispositions = await captureHistoricalDispositions(page, shared.fetched.packets)
  await page.screenshot({ path: testInfo.outputPath('case-unavailable.png'), fullPage: true })
  const ledgers = readIndexLedgers(process.env.CDT_RECOVERY_IDENTITY)
  const familyReceipts = readFamilyReceipts(process.env.CDT_RECOVERY_IDENTITY)
  const evidence = {
    schema: 'cdt-stage4-journey/v1', journeyId: `S4-CASE-MATRIX@${testInfo.project.name}`,
    actions: observedActions(['open-declared-url', 'open-origins', 'select-report-build-25.12',
      'open-investigation', 'inspect-hierarchy', 'open-case-matrix']),
    primaryDeepLinked: shared.opened.primaryDeepLinked, hierarchy: shared.hierarchy,
    layout: shared.layout, servedAssets: shared.assets,
    referenceComparison: { ...(await frozenFutureLayout()), currentProductionC: true, hierarchy: shared.hierarchy },
    casePins: shared.fetched.casePins, packetBodyDigests: shared.fetched.packetBodyDigests,
    queue: { context: shared.fetched.queue.context, keys: (shared.fetched.queue.rows ?? []).map(row => row.caseKey) },
    testEvidencePins: testEvidencePinsOf(shared.fetched.packets),
    matrixPins: { 'case-entry': caseEntry },
    historicalDispositions: dispositions,
    originalNegative: { sourceId: 'BCIN-9122', label: '26.09', synthetic: false, liveOriginal: false, identity: { id: 'a-later-26.09', version: '26.09' } },
    displayedAssertion: caseUi.displayedAssertion, originalAttempt: caseUi.originalAttempt,
    pilotAcquisition: ledgers, familyReceipts,
    acquisitionEvidence: acquisitionEvidenceOf({ ledgers, familyReceipts }),
    liveAcceptanceClaim: captureMode() === 'live', realInstanceAcceptance: false,
  }
  await attachCapture(page, testInfo, { ...shared, evidence })
})

test('S4-RELEASE-MATRIX', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const shared = await captureShared(page, testInfo)
  const dispositions = await captureHistoricalDispositions(page, shared.fetched.packets)
  await openReleaseMatrix(page)
  const releaseEntry = await captureMatrixEntry(page, 'release-entry')
  await attachJson(testInfo, 'matrix-api', releaseEntry.raw)
  const ledgers = readIndexLedgers(process.env.CDT_RECOVERY_IDENTITY)
  const familyReceipts = readFamilyReceipts(process.env.CDT_RECOVERY_IDENTITY)
  const evidence = {
    schema: 'cdt-stage4-journey/v1', journeyId: `S4-RELEASE-MATRIX@${testInfo.project.name}`,
    actions: observedActions(['open-declared-url', 'open-origins', 'select-report-build-25.12',
      'open-investigation', 'inspect-hierarchy', 'open-release-matrix']),
    primaryDeepLinked: shared.opened.primaryDeepLinked, hierarchy: shared.hierarchy,
    layout: shared.layout, servedAssets: shared.assets,
    referenceComparison: { ...(await frozenFutureLayout()), currentProductionC: true, hierarchy: shared.hierarchy },
    casePins: shared.fetched.casePins, packetBodyDigests: shared.fetched.packetBodyDigests,
    queue: { context: shared.fetched.queue.context, keys: (shared.fetched.queue.rows ?? []).map(row => row.caseKey) },
    testEvidencePins: testEvidencePinsOf(shared.fetched.packets),
    matrixPins: { 'release-entry': releaseEntry },
    historicalDispositions: dispositions,
    originalNegative: { sourceId: 'BCIN-9122', label: '26.09', synthetic: false, liveOriginal: false, identity: { id: 'a-later-26.09', version: '26.09' } },
    pilotAcquisition: ledgers, familyReceipts,
    acquisitionEvidence: acquisitionEvidenceOf({ ledgers, familyReceipts }),
    liveAcceptanceClaim: captureMode() === 'live', realInstanceAcceptance: false,
  }
  await attachCapture(page, testInfo, { ...shared, evidence })
  await page.screenshot({ path: testInfo.outputPath('release-matrix.png'), fullPage: true })
})
