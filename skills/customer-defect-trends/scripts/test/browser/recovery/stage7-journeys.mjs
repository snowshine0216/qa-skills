import { expect } from '@playwright/test'
import { holdManagerRefresh } from './origins-refresh.mjs'
import { jsonGet } from './stage2-capture-helpers.mjs'
import {
  captureHierarchy, captureInvestigationLayout, NODE_IDS, PR_9507, waitForPinnedPacket,
} from './stage3-capture-helpers.mjs'
import { openManager, openReleasedChanges, selectRelease } from './stage5-capture-helpers.mjs'
import { CONFLICT_KEY } from './fixtures/conflict.mjs'
import { coverageMembers } from './fixtures/metrics.mjs'
import {
  assertCanonicalRelease, buildJourneyUrl, collectStage7JourneyEvidence, createStage7Readers,
  FIXTURE_EARLIER,
} from './stage7-journey-evidence.mjs'
import {
  assertLiveMetricSource, assertLiveObservationSource, assertLivePrevention,
  guardHistoricalCases, journeySourceState, runLiveOriginJourney01,
} from './stage7-live-readiness.mjs'
export { JOURNEY_IDS } from './stage7-journey-evidence.mjs'

async function runJourney01({ page, harness, mode, evidence }) {
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('tab', { name: 'Statistics' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  if (mode === 'live') return runLiveOriginJourney01(page, evidence)
  await page.locator('[data-report-build-choice="25.12"]').click()
  await page.locator('[data-origin-bucket="earlier-release"]').click()
  await expect(page.locator('[data-origin-member-key]')).toHaveText([...FIXTURE_EARLIER])
  await expect(page.locator('[data-origin-member-key="BCIN-9122"]')).toHaveCount(0)
  await page.locator('[data-origin-member-key="BCIN-6936"]').click()
  await waitForPinnedPacket(page, 'BCIN-6936')
  await captureHierarchy(page)
  await expect(page.locator('[data-pinned-case]')).toContainText('BCIN-9122')
  await expect(page.locator('[data-pinned-case]')).toContainText('25.11')
  await assertCanonicalRelease(page)
}

async function runJourney02({ page, harness, mode, evidence }) {
  const limits = await guardHistoricalCases({ page, harness, mode, evidence, keys: ['BCDA-9507'] })
  if (limits.length) return limits
  await page.goto(buildJourneyUrl(harness.url, {
    view: 'investigation', reportBuild: '25.12', release: '25.12', case: 'BCDA-9507',
  }), { waitUntil: 'domcontentloaded' })
  await waitForPinnedPacket(page, 'BCDA-9507')
  await expect(page.locator('[data-source-kind]')).toHaveAttribute('data-source-kind', 'defect')
  await expect(page.locator('[data-node-id="change"] a')).toHaveAttribute('href', PR_9507)
  await expect(page.locator('[data-node-id="artifact"]')).toContainText('pr-link-is-not-affected-artifact')
  await page.locator('[data-node-open="tests"]').click()
  await expect(page.locator('[data-node-id="tests"]')).toContainText('artifact-applicability-unresolved')
  await expect(page.locator('[data-node-id="tests"]')).not.toContainText(/untested/i)
  await assertCanonicalRelease(page)
}

async function runJourney03({ page, harness, mode }) {
  await openManager(page, harness.url)
  await openReleasedChanges(page)
  await selectRelease(page, '25.12')
  await selectRelease(page, '25.11')
  if (mode !== 'live') {
    const delayed11 = await holdManagerRefresh(page, '25.11')
    await selectRelease(page, '25.08')
    delayed11()
    await page.waitForTimeout(50)
  } else {
    await selectRelease(page, '25.08')
  }
  await expect(page.locator('[data-feature-release="25.08"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-feature-details]')).toHaveAttribute('data-selected-release', '25.08')
  const manager = await jsonGet(page, '/api/manager?release=25.08')
  expect(manager.featureRelease ?? manager.features?.release).toBe('25.08')
  await page.goBack()
  await expect(page.locator('[data-feature-release="25.11"]')).toHaveAttribute('aria-pressed', 'true')
  await page.goForward()
  await expect(page.locator('[data-feature-details]')).toHaveAttribute('data-selected-release', '25.08')
  await assertCanonicalRelease(page)
}

async function runJourney04({ page, harness, mode, evidence }) {
  const limits = await guardHistoricalCases({
    page, harness, mode, evidence, keys: ['BCFR-4871', 'BCED-4942'],
  })
  if (limits.length) return limits
  await page.goto(buildJourneyUrl(harness.url, {
    view: 'investigation', reportBuild: '25.12', release: '25.12', case: 'BCFR-4871',
  }), { waitUntil: 'domcontentloaded' })
  await waitForPinnedPacket(page, 'BCFR-4871')
  await expect(page.locator('[data-source-kind]')).toHaveAttribute('data-source-kind', 'unknown')
  await expect(page.locator('[data-pinned-case]')).toContainText('reviewed unknown')
  await page.locator('[data-queue-row][data-case-key="BCED-4942"]').click()
  await waitForPinnedPacket(page, 'BCED-4942')
  await expect(page.locator('[data-source-kind]')).toHaveAttribute('data-source-kind', 'other')
  await expect(page.locator('[data-pinned-case]')).toContainText('NDE-iframe')
  await expect(page.locator('[data-pinned-case]')).toContainText('26.02')
  await expect(page.locator('[data-pinned-case]')).not.toContainText(/proven introduction/i)
  await assertCanonicalRelease(page)
}

async function runJourney05({ page, harness, mode, evidence }) {
  await openManager(page, harness.url)
  await openReleasedChanges(page)
  const sources = journeySourceState(evidence)
  if (mode === 'live' && !(await assertLiveMetricSource(page, sources.metric))) return
  await selectRelease(page, '25.12')
  await page.locator('button[data-metric-id="behavioral-plan-coverage"]').click()
  await expect(page.locator('[data-members]')).toBeVisible()
  const members = coverageMembers('T12')
  const shownA = (await page.locator('[data-numerator] [data-member-id]').allTextContents()).sort()
  const shownQ = (await page.locator('[data-denominator] [data-member-id]').allTextContents()).sort()
  const manager = await jsonGet(page, '/api/manager?release=25.12')
  const detail = await jsonGet(page, `/api/metrics/behavioral-plan-coverage?release=25.12&bundleVersion=${manager.bundleVersion}`)
  const unknown = [...(detail.missingness?.ids ?? [])].sort()
  const expectedA = mode === 'live' ? (detail.numerator?.ids ?? []) : members.A
  const expectedQ = mode === 'live' ? (detail.denominator?.ids ?? []) : [...members.A, ...members.G, ...members.U]
  expect(shownA).toEqual([...expectedA].sort())
  expect(shownQ).toEqual([...expectedQ].sort())
  if (mode !== 'live') expect(unknown).toEqual([...members.U].sort())
  if (mode !== 'live') expect(members.A.length + members.G.length + members.U.length).toBe(shownQ.length)
  expect(unknown.every((id) => shownQ.includes(id))).toBe(true)
}

async function runJourney06({ page, harness, mode, evidence }) {
  await page.goto(buildJourneyUrl(harness.url, {
    view: 'origins', reportBuild: '25.12', release: '25.12',
  }), { waitUntil: 'domcontentloaded' })
  if (mode !== 'live') await page.locator('[data-report-build-choice="25.12"]').click()
  const sources = journeySourceState(evidence)
  const observation = page.locator('[data-claim-kind="source-observation"]')
  if (mode === 'live' && !(await assertLiveObservationSource(page, sources.sourceObservations))) return
  await expect(observation).toBeVisible()
  const caseKey = mode === 'live'
    ? evidence.api.investigation.sourceObservations[0].memberRefs[0] : 'BCIN-6936'
  await observation.locator(`button[data-member-id="${caseKey}"]`).click()
  await expect(page.locator('[data-issue-detail], [data-pinned-case]').first()).toContainText(caseKey)
  await page.getByRole('tab', { name: 'Investigation' }).click()
  await page.locator(`[data-queue-row][data-case-key="${caseKey}"]`).click()
  await waitForPinnedPacket(page, caseKey)
  if (mode === 'live') return assertLivePrevention(page, sources.prevention, caseKey)
  const action = page.locator('[data-proposed-action]')
  await expect(action).toHaveAttribute('data-action-state', 'proposed')
  await expect(action).not.toContainText(/approved|implemented/i)
  await assertCanonicalRelease(page)
}

async function runJourney07({ page, harness }) {
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-decisions]')).toBeVisible()
  await expect(page.locator('[data-decisions]')).toContainText(/conflicted [1-9]/)
  const manager = await jsonGet(page, '/api/manager?release=25.12')
  expect(manager.decisions.rca.conflicted.count).toBeGreaterThanOrEqual(1)
  expect(manager.rca.rows.filter((row) => row.count > 0 && ['missed-test', 'process-gap'].includes(row.rcaClass))).toEqual([])
  await page.goto(`${harness.url}/overlay`, { waitUntil: 'domcontentloaded' })
  await page.locator(`[data-overlay-key="${CONFLICT_KEY}"]`).click()
  const field = page.locator('[data-conflict] [data-conflict-field="rca"]')
  await expect(field).toBeVisible()
  await expect(field).toHaveAttribute('data-prior', 'missed-test')
  await expect(field).toHaveAttribute('data-candidate', 'process-gap')
}

async function runJourney08({ page, harness, mode, evidence }, testInfo) {
  const limits = await guardHistoricalCases({ page, harness, mode, evidence, keys: ['BCIN-6936'] })
  if (limits.length) return limits
  await page.goto(buildJourneyUrl(harness.url, {
    view: 'investigation', reportBuild: '25.12', release: '25.12', case: 'BCIN-6936',
  }), { waitUntil: 'domcontentloaded' })
  await waitForPinnedPacket(page, 'BCIN-6936')
  expect(NODE_IDS).toEqual(['customer', 'change', 'artifact', 'tests', 'investigation', 'action'])
  await captureHierarchy(page)
  await captureInvestigationLayout(page, testInfo)
  await assertCanonicalRelease(page)
}

const JOURNEYS = Object.freeze({
  'J-END-01': runJourney01, 'J-END-02': runJourney02, 'J-END-03': runJourney03, 'J-END-04': runJourney04,
  'J-END-05': runJourney05, 'J-END-06': runJourney06, 'J-END-07': runJourney07, 'J-END-08': runJourney08,
})

export async function runEndToEndJourney({ page, journeyId, harness, mode, testInfo }) {
  const evidence = await collectStage7JourneyEvidence({
    journeyId, captureMode: mode, targetUrl: harness.targetUrl ?? harness.url,
    ...createStage7Readers(page, harness.url),
  })
  const addedObservations = await JOURNEYS[journeyId]({ page, harness, mode, evidence }, testInfo) ?? []
  return { ...evidence, observations: [...evidence.observations, ...addedObservations] }
}
