import { expect } from '@playwright/test'
import { captureHierarchy, waitForPinnedPacket } from './stage3-capture-helpers.mjs'
import { assertCanonicalRelease, buildJourneyUrl, statusOf } from './stage7-journey-evidence.mjs'

export function journeySourceState(evidence) {
  const actions = evidence.api.prevention?.actions ?? []
  const metricStatus = statusOf(evidence, 'metrics.behavioral-plan-coverage')
  return {
    metric: { status: metricStatus, available: metricStatus !== 'not-collected' },
    sourceObservations: {
      status: statusOf(evidence, 'findings.sourceObservations'),
      count: evidence.api.investigation?.sourceObservations?.length ?? 0,
    },
    prevention: { status: statusOf(evidence, 'prevention'), actions },
  }
}

export async function assertLiveMetricSource(page, metric) {
  if (metric.status !== 'not-collected') {
    expect(metric.status).not.toBe('unknown')
    return true
  }
  const release = page.locator('[data-feature-release="25.12"]')
  if (await release.count()) await release.click()
  const button = page.locator('button[data-metric-id="behavioral-plan-coverage"]')
  if (await button.count()) {
    await button.click()
    await expect(page.locator('[data-members]')).toHaveAttribute('data-acquisition-status', 'not-collected')
  } else {
    await expect(page.locator('[data-members]')).toHaveCount(0)
  }
  return false
}

export async function assertLiveObservationSource(page, source) {
  if (source.status === 'not-collected') {
    await expect(page.locator('[data-claim-readiness="source-observation"]')).toBeVisible()
    return false
  }
  expect(source.status).toBe('captured')
  if (source.count > 0) return true
  await expect(page.locator('[data-claim-kind="source-observation"]')).toHaveCount(0)
  return false
}

const preventionActionFor = (prevention, caseKey) => prevention.actions.find((row) => (
  row.caseKey === caseKey || row.links?.caseKeys?.includes(caseKey)
)) ?? null

export async function assertLivePrevention(page, prevention, caseKey) {
  const action = page.locator('[data-proposed-action]')
  const sourcedAction = page.locator('[data-proposed-action][data-action-state]')
  if (prevention.status === 'not-collected') {
    await expect(action).toBeVisible()
    await expect(sourcedAction).toHaveCount(0)
    return []
  }
  expect(prevention.status).toBe('captured')
  const actual = preventionActionFor(prevention, caseKey)
  if (!actual) {
    await expect(action).toBeVisible()
    await expect(sourcedAction).toHaveCount(0)
    return [{
      source: `prevention.case.${caseKey}`, status: 'not-collected',
      reason: 'no captured action for case',
    }]
  }
  await expect(action).toHaveAttribute('data-action-state', actual.state)
  if (actual.state === 'proposed') await expect(action).not.toContainText(/approved|implemented/i)
  return []
}

export function historicalCaseLimits(evidence, keys) {
  const status = statusOf(evidence, 'cases')
  const captured = new Set((evidence.api.cases?.rows ?? []).map(row => row.caseKey))
  return keys.filter(key => status !== 'captured' || !captured.has(key)).map(key => ({
    source: `cases.historical-case.${key}`,
    status: 'not-collected',
    reason: status === 'captured'
      ? 'expected historical case absent from captured live source'
      : `case inventory ${status}`,
  }))
}

export async function guardHistoricalCases({ page, harness, mode, evidence, keys }) {
  if (mode !== 'live') return []
  const limits = historicalCaseLimits(evidence, keys)
  if (limits.length === 0) return []
  const key = limits[0].source.split('.').at(-1)
  await page.goto(buildJourneyUrl(harness.url, {
    view: 'investigation', reportBuild: '25.12', release: '25.12', case: key,
  }), { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-investigation]')).toBeVisible()
  await expect(page.locator(`[data-pinned-case][data-case-key="${key}"]`)).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('not_found')
  return limits
}

export async function runLiveOriginJourney01(page, evidence) {
  if (statusOf(evidence, 'origins') === 'not-collected') {
    await expect(page.locator('[data-origin-population]')).toHaveText('—')
    await expect(page.locator('[data-origin-member-key]')).toHaveCount(0)
    return []
  }
  await page.locator('[data-report-build-choice="25.12"]').click()
  const bucket = page.locator('[data-origin-bucket="earlier-release"]')
  if (await bucket.count()) await bucket.click()
  if (statusOf(evidence, 'origins.earlier-release-members') === 'not-collected') {
    await expect(page.locator('[data-origin-member-key]')).toHaveCount(0)
    return []
  }
  const actual = evidence.api.earlierReleaseMembers?.memberIds ?? []
  await expect(page.locator('[data-origin-member-key]')).toHaveText(actual)
  if (!actual.includes('BCIN-6936')) {
    return [{
      source: 'origins.historical-case.BCIN-6936', status: 'not-collected',
      reason: 'expected historical case absent from captured live source',
    }]
  }
  await page.locator('[data-origin-member-key="BCIN-6936"]').click()
  await waitForPinnedPacket(page, 'BCIN-6936')
  await captureHierarchy(page)
  await assertCanonicalRelease(page)
  return []
}
