import { writeFile } from 'node:fs/promises'
import { expect } from '@playwright/test'
import { METRIC_IDS } from '../../../lib/analytics/schema.mjs'
import {
  buildReviewedHtml,
  listCssUrls,
  listStylesheetHrefs,
} from '../../../lib/evidence/inlineReviewedHtml.mjs'
import { captureServedAssets, jsonGet } from './stage2-capture-helpers.mjs'
import { isolatedCaptureShouldAttach } from './stage3-capture-helpers.mjs'

export { captureServedAssets, isolatedCaptureShouldAttach, jsonGet }

export const RELEASES = Object.freeze(['25.12', '25.11', '25.08'])

export function captureMode() {
  return process.env.CDT_RECOVERY_CAPTURE_MODE ?? 'candidate-isolated'
}

export function requestedTarget() {
  const value = process.env.CDT_RECOVERY_TARGET_URL
  if (!value) throw new Error('CDT_RECOVERY_TARGET_URL must name the capture URL')
  if (!process.env.CDT_RECOVERY_CAPTURE_MODE) throw new Error('CDT_RECOVERY_CAPTURE_MODE must be live or candidate-isolated')
  const target = new URL(value)
  const local = ['127.0.0.1', 'localhost'].includes(target.hostname)
  if (!local || !target.port || target.search || target.hash) throw new Error(`invalid capture URL: ${value}`)
  if (captureMode() === 'live') {
    if (target.port !== '4320' || target.pathname !== '/statistics') throw new Error(`invalid live URL: ${value}`)
  } else if (target.port === '4320' || target.pathname !== '/') {
    throw new Error('candidate-isolated capture must use localhost non-4320 /')
  }
  return target
}

export async function clickElement(locator) {
  await locator.evaluate((node) => node.click())
}

export async function attachJson(testInfo, name, value) {
  const path = testInfo.outputPath(`${name}.json`)
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
  await testInfo.attach(name, { path, contentType: 'application/json' })
}

export async function attachHtml(page, testInfo) {
  const html = await page.content()
  const reviewed = buildReviewedHtml({
    html,
    assetsByHref: await collectReviewAssets({ page, html }),
  })
  const path = testInfo.outputPath('reviewed.html')
  await writeFile(path, reviewed)
  await testInfo.attach('reviewed-html', { path, contentType: 'text/html' })
}

async function collectReviewAssets({ page, html }) {
  const base = page.url()
  const hrefs = listStylesheetHrefs({ html })
  const cssEntries = await fetchMapped({ page, base, hrefs, as: 'text' })
  const fontHrefs = unique(cssEntries.flatMap(([, css]) => (
    listCssUrls({ css }).filter((url) => url.startsWith('/fonts/'))
  )))
  const fontEntries = await fetchMapped({ page, base, hrefs: fontHrefs, as: 'bytes' })
  return Object.fromEntries([...cssEntries, ...fontEntries])
}

function unique(values) {
  return [...new Set(values)]
}

async function fetchMapped({ page, base, hrefs, as }) {
  const bodies = await Promise.all(hrefs.map((href) => fetchAsset({ page, base, href, as })))
  return hrefs.flatMap((href, index) => (bodies[index] == null ? [] : [[href, bodies[index]]]))
}

async function fetchAsset({ page, base, href, as }) {
  try {
    const response = await page.request.get(new URL(href, base).href)
    if (!response.ok()) return null
    if (as === 'text') return response.text()
    return Buffer.from(await response.body())
  } catch {
    return null
  }
}

export async function openManager(page, targetUrl) {
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
}

export async function openReleasedChanges(page) {
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await expect(page.locator('[data-metrics]')).toBeVisible()
  await expect(page.locator('[data-feature-release="25.12"]')).toBeVisible()
}

export async function selectRelease(page, release) {
  await clickElement(page.locator(`[data-feature-release="${release}"]`))
  await expect(page.locator(`[data-feature-release="${release}"]`)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-metrics] button[data-metric-id]')).toHaveCount(24)
}

export async function captureReleaseMetrics(page, release) {
  await selectRelease(page, release)
  const ids = await page.locator('[data-metrics] button[data-metric-id]').evaluateAll(
    (nodes) => nodes.map((node) => node.getAttribute('data-metric-id')),
  )
  expect([...new Set(ids)].sort()).toEqual([...METRIC_IDS].sort())
  const manager = await jsonGet(page, `/api/manager?release=${release}`)
  const metrics = await jsonGet(page, `/api/metrics?release=${release}&bundleVersion=${manager.bundleVersion}`)
  return { release, manager, metrics, metricIds: ids }
}

export async function openMetricDrawer(page, metricId) {
  await clickElement(page.locator(`button[data-metric-id="${metricId}"]`))
  await expect(page.locator('[data-members]')).toBeVisible()
}

export async function captureComparisonSurface(page) {
  await expect(page.locator('[data-comparisons]')).toBeVisible()
  await expect(page.locator('[data-comparison-kind="hermetic-demonstration"]')).toBeVisible()
  await page.locator('[data-comparison-id="hermetic-eligible"] [data-comparison-cell="n11"]').click()
  await expect(page.locator('[data-numerator] [data-member-id]').first()).toBeVisible()
  const eligibleMembers = await page.locator('[data-numerator] [data-member-id]').allTextContents()
  await clickElement(page.locator('button[data-comparison-surface="Library-Dossier"]'))
  await expect(page.locator('[data-eligibility-status="not-evaluable"]')).toContainText('inference-not-eligible')
  await page.locator('[data-comparison-id="release-incompatible"] [data-comparison-cell="n00"]').click()
  const ineligibleMembers = await page.locator('[data-numerator] [data-member-id]').allTextContents()
  const manager = await jsonGet(page, '/api/manager?release=25.12')
  return {
    manager,
    eligibleMembers: [...eligibleMembers].sort(),
    ineligibleMembers: [...ineligibleMembers].sort(),
    eligibility: { status: 'not-evaluable', reason: 'inference-not-eligible' },
  }
}

export async function attachStage5Capture(page, testInfo, { identity, assets, evidence, metricsApi, comparisonApi }) {
  await attachHtml(page, testInfo)
  await attachJson(testInfo, 'served-identity', identity)
  await attachJson(testInfo, 'served-assets', assets)
  await attachJson(testInfo, 'metrics-api', metricsApi)
  await attachJson(testInfo, 'comparison-api', comparisonApi)
  await attachJson(testInfo, 'journey-evidence', evidence)
}
