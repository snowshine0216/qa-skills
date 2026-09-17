import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'
import { runEndToEndJourney } from './stage7-journeys.mjs'
import { collectStage7JourneyEvidence, createStage7Readers } from './stage7-journey-evidence.mjs'
import { guardHistoricalCases } from './stage7-live-readiness.mjs'

let harness
let completeHarness
let outputRoot
let completeOutputRoot

test.beforeAll(async () => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-stage7-live-limits-'))
  const started = await startPersistedServer({
    outputRoot,
    seedOrigins: true,
    seedInvestigation: true,
    seedFindings: true,
    findingsVariant: 'observation-only',
  })
  harness = {
    ...started,
    mode: 'live',
    targetUrl: `${started.url}/?view=statistics`,
  }
  completeOutputRoot = await mkdtemp(join(tmpdir(), 'cdt-stage7-live-complete-'))
  const complete = await startPersistedServer({
    outputRoot: completeOutputRoot,
    seedOrigins: true,
    seedInvestigation: true,
    seedFindings: true,
    findingsVariant: 'complete',
  })
  completeHarness = {
    ...complete,
    mode: 'live',
    targetUrl: `${complete.url}/?view=statistics`,
  }
})

test.afterAll(async () => {
  await harness?.close()
  await completeHarness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
  if (completeOutputRoot) await rm(completeOutputRoot, { recursive: true, force: true })
})

test('LIMIT-J-END-01 reconciles live origin members to the source API', async ({ page }, testInfo) => {
  const evidence = await runEndToEndJourney({
    page, testInfo, harness, mode: 'live', journeyId: 'J-END-01',
  })
  expect(evidence.observations).toEqual(expect.arrayContaining([
    expect.objectContaining({ source: 'origins', status: 'captured' }),
    expect.objectContaining({ source: 'origins.earlier-release-members', status: 'captured' }),
  ]))
})

test('LIMIT-J-END-05 asserts a missing metric before opening a drawer', async ({ page }, testInfo) => {
  const evidence = await runEndToEndJourney({
    page, testInfo, harness, mode: 'live', journeyId: 'J-END-05',
  })
  expect(evidence.api.coverageMetric).toMatchObject({ status: 'not-collected', httpStatus: 404 })
  await expect(page.locator('[data-members]')).toHaveCount(0)
})

test('LIMIT-J-END-02 records a missing historical case', async ({ page }) => {
  const evidence = await collectStage7JourneyEvidence({
    journeyId: 'LIMIT-J-END-02', captureMode: 'live', targetUrl: harness.targetUrl,
    ...createStage7Readers(page, harness.url),
  })
  const limits = await guardHistoricalCases({
    page, harness, mode: 'live', evidence, keys: ['MISSING-HISTORICAL'],
  })
  expect(limits).toEqual([expect.objectContaining({
    source: 'cases.historical-case.MISSING-HISTORICAL', status: 'not-collected',
  })])
})

test('LIMIT-J-END-06 records an observed source without a matching prevention action', async ({ page }, testInfo) => {
  const evidence = await runEndToEndJourney({
    page, testInfo, harness, mode: 'live', journeyId: 'J-END-06',
  })
  expect(evidence.api.investigation.sourceObservations).toHaveLength(1)
  expect(evidence.api.prevention.actions).toEqual([])
  expect(evidence.observations).toContainEqual(expect.objectContaining({
    source: 'prevention.case.BCIN-6936', status: 'not-collected',
  }))
  await expect(page.locator('[data-proposed-action]')).toBeVisible()
  await expect(page.locator('[data-proposed-action][data-action-state]')).toHaveCount(0)
})

test('LIMIT-J-END-06 compares the rendered action state with the complete source', async ({ page }, testInfo) => {
  const evidence = await runEndToEndJourney({
    page, testInfo, harness: completeHarness, mode: 'live', journeyId: 'J-END-06',
  })
  const actual = evidence.api.prevention.actions.find((row) => row.links?.caseKeys?.includes('BCIN-6936'))
  expect(actual).toBeTruthy()
  await expect(page.locator('[data-proposed-action]')).toHaveAttribute('data-action-state', actual.state)
})
