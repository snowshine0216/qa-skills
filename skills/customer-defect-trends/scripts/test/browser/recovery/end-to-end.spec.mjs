import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
import { JOURNEY_IDS, runEndToEndJourney } from './stage7-journeys.mjs'
import { attachStage7JourneyEvidence, buildJourneyUrl } from './stage7-journey-evidence.mjs'
import { startPersistedServer } from './persisted-server.mjs'
import { launchPreparedServer } from './prepared-server-launcher.mjs'
import { attachStage6Capture } from './stage6-capture-helpers.mjs'

const expect = baseExpect.configure({ timeout: 8_000 })
const mode = process.env.CDT_RECOVERY_CAPTURE_MODE ?? 'persisted-fixture'
let harness

async function startEndToEndHarness() {
  if (mode === 'live') {
    const requested = process.env.CDT_RECOVERY_TARGET_URL ?? 'http://127.0.0.1:4320/'
    return { url: buildJourneyUrl(requested), targetUrl: requested, mode, close: async () => {} }
  }
  const target = mode === 'candidate-isolated' && process.env.CDT_RECOVERY_TARGET_URL
    ? new URL(process.env.CDT_RECOVERY_TARGET_URL) : null
  if (mode === 'candidate-isolated') {
    if (!process.env.CDT_RECOVERY_IDENTITY) {
      throw new Error('CDT_RECOVERY_IDENTITY must name the prepared Stage7 identity')
    }
    return launchPreparedServer({
      identityPath: process.env.CDT_RECOVERY_IDENTITY,
      host: target?.hostname ?? '127.0.0.1', port: target ? Number(target.port) : 0,
    })
  }
  const outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-s7-'))
  const started = await startPersistedServer({
    outputRoot, host: target?.hostname ?? '127.0.0.1', port: target ? Number(target.port) : 0,
    seedOrigins: true, seedInvestigation: true, seedApplicability: true,
    seedFindings: true, seedConflict: true, seedMetrics: true,
  })
  return { ...started, outputRoot, targetUrl: process.env.CDT_RECOVERY_TARGET_URL ?? started.url, mode }
}

async function closeEndToEndHarness() {
  await harness?.close?.()
  if (harness?.outputRoot) await rm(harness.outputRoot, { recursive: true, force: true })
}

async function execute(page, testInfo, journeyId) {
  const evidence = await runEndToEndJourney({ page, journeyId, harness, mode, testInfo })
  await attachStage7JourneyEvidence(testInfo, evidence)
  await attachStage6Capture({
    page, testInfo, journeyId, synthetic: journeyId === 'J-END-07', mode,
    api: evidence.api.investigation, targetUrl: harness.targetUrl,
  })
  return evidence
}

test.beforeAll(async () => {
  test.setTimeout(180_000)
  harness = await startEndToEndHarness()
})

test.afterAll(async () => {
  await closeEndToEndHarness()
})

test('J-END-01', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  expect(JOURNEY_IDS).toContain('J-END-01')
  await execute(page, testInfo, 'J-END-01')
})

test('J-END-02', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await execute(page, testInfo, 'J-END-02')
})

test('J-END-03', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await execute(page, testInfo, 'J-END-03')
})

test('J-END-04', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await execute(page, testInfo, 'J-END-04')
})

test('J-END-05', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await execute(page, testInfo, 'J-END-05')
})

test('J-END-06', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await execute(page, testInfo, 'J-END-06')
})

test('J-END-07', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  test.skip(mode === 'live', 'J-END-07 writes a synthetic refresh')
  const evidence = await execute(page, testInfo, 'J-END-07')
  if (mode === 'candidate-isolated') {
    expect(evidence.identityObservation.candidateRevision).toMatch(/^[a-f0-9]{64}$/)
    expect(evidence.identityObservation.candidateRevision).not.toBe(
      evidence.identityObservation.bundleVersion,
    )
  }
})

test('J-END-08', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  await execute(page, testInfo, 'J-END-08')
})
