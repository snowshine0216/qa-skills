import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
import { METRIC_IDS } from '../../../lib/analytics/schema.mjs'
import { seedMetricsFixture } from './fixtures/metrics.mjs'
import { startPersistedServer } from './persisted-server.mjs'

const expect = baseExpect.configure({ timeout: 8_000 })
const RELEASES = Object.freeze(['25.12', '25.11', '25.08'])
const sha256 = (value) => createHash('sha256').update(value).digest('hex')
const json = (page, path) => page.evaluate(async (url) => {
  const response = await fetch(url)
  return { status: response.status, body: await response.json() }
}, path)

let harness
let outputRoot

const openChanges = async (page) => {
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await expect(page.locator('[data-metrics]')).toBeVisible()
  await expect(page.locator('[data-feature-release="25.12"]')).toBeVisible()
}

const selectRelease = async (page, release) => {
  await page.locator(`[data-feature-release="${release}"]`).evaluate((node) => node.click())
  await expect(page.locator(`[data-feature-release="${release}"]`)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-metrics] button[data-metric-id]')).toHaveCount(24)
}

test.beforeAll(async () => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-s54-'))
  harness = await startPersistedServer({ outputRoot })
  await seedMetricsFixture({ snapshotRoot: harness.paths.snapshotRoot, snapshotId: harness.identity.snapshotId })
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('renders-all-24-metric-dispositions', async ({ page }) => {
  test.setTimeout(90_000)
  await openChanges(page)
  for (const release of RELEASES) {
    await selectRelease(page, release)
    await expect(page.locator('[data-metrics] button[data-metric-id]')).toHaveCount(24)
    const ids = await page.locator('[data-metrics] button[data-metric-id]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-metric-id')))
    expect([...new Set(ids)].sort()).toEqual([...METRIC_IDS].sort())
    await expect(page.locator('[data-metric-id="customer-first-discovery-share"]')).toBeVisible()
    await expect(page.locator('[data-metrics] [data-acquisition-status]').first()).toBeVisible()
    await expect(page.locator('[data-metric-id="delivered-code-churn"]')).toContainText('Eligible delivered')
    await expect(page.locator('[data-metric-id="delivered-code-churn"]')).not.toHaveText(/PR sum|Feature-linked PR/i)
  }
})

test('drawer-members-reconcile-to-persisted-bundle', async ({ page }) => {
  test.setTimeout(90_000)
  await openChanges(page)
  await selectRelease(page, '25.12')
  const manager = await json(page, '/api/manager?release=25.12')
  const query = `release=25.12&bundleVersion=${manager.body.bundleVersion}`
  await page.locator('button[data-metric-id="test-customer-defect-ratio"]').click()
  await expect(page.locator('[data-members]')).toBeVisible()
  const detail = await json(page, `/api/metrics/test-customer-defect-ratio?${query}`)
  const shown = (await page.locator('[data-numerator] [data-member-id]').allTextContents()).sort()
  const expected = [...detail.body.membership.numeratorIds].sort()
  expect(shown).toEqual(expected)
  expect(shown).toHaveLength(21)
  expect(sha256(shown.join('\n'))).toBe(sha256(expected.join('\n')))
  await page.locator('[data-drawer-close]').click()
  await page.locator('button[data-metric-id="change-revalidation-completeness"]').click()
  await expect(page.locator('[data-members]')).toBeVisible()
  const withheld = await json(page, `/api/metrics/change-revalidation-completeness?${query}`)
  expect(await page.locator('[data-numerator] [data-member-id]').allTextContents().then((ids) => [...ids].sort()))
    .toEqual([...(withheld.body.membership.numeratorIds ?? [])].sort())
})

test('release-switch-invalidates-old-metric-detail', async ({ page }) => {
  test.setTimeout(90_000)
  const pending = []
  await page.route('**/api/metrics/*', async (route) => {
    if (new URL(route.request().url()).pathname.includes('/cell')) return route.continue()
    await new Promise((resolve) => pending.push({ release: new URL(route.request().url()).searchParams.get('release'), resume: resolve }))
    await route.continue()
  })
  await openChanges(page)
  await selectRelease(page, '25.12')
  await page.locator('button[data-metric-id="test-customer-defect-ratio"]').click()
  await expect.poll(() => pending.length).toBe(1)
  await selectRelease(page, '25.11')
  await selectRelease(page, '25.08')
  await page.locator('button[data-metric-id="test-customer-defect-ratio"]').click()
  await expect.poll(() => pending.length).toBe(2)
  pending[0].resume()
  await page.waitForTimeout(50)
  pending[1].resume()
  await expect(page.locator('[data-members]')).toBeVisible()
  await expect(page.locator('[data-members]')).toHaveAttribute('data-members-release', '25.08')
  const ids = await page.locator('[data-numerator] [data-member-id]').allTextContents()
  expect(ids.length).toBeGreaterThan(0)
  expect(ids.every((id) => id.startsWith('T08-'))).toBe(true)
  await expect(page.locator('[data-feature-release="25.08"]')).toHaveAttribute('aria-pressed', 'true')
})

test('mobile-metric-reasons-remain-readable', async ({ page }) => {
  test.setTimeout(90_000)
  await openChanges(page)
  await expect(page.locator('[data-metric-id="change-revalidation-completeness"]')).toBeVisible()
  await expect(page.locator('[data-metrics]')).toContainText('missing-source')
  await page.locator('button[data-metric-id="change-revalidation-completeness"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-drawer-close]')).toBeFocused()
  await expect(page.locator('[data-members] dd[data-next-action="supply-coverage-adapter"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-drawer][data-open="true"]')).toHaveCount(0)
  await expect(page.locator('button[data-metric-id="change-revalidation-completeness"]')).toBeFocused()
  const overflow = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth <= innerWidth + 1,
    body: document.body.scrollWidth <= innerWidth + 1,
  }))
  expect(overflow.doc).toBe(true)
  expect(overflow.body).toBe(true)
})

test('comparison-members-and-uncertainty-reconcile-with-selected-scope', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  await expect(page.locator('[data-comparisons]')).toBeVisible()
  await expect(page.locator('[data-comparison-kind="hermetic-demonstration"]')).toBeVisible()
  await expect(page.locator('[data-comparison-kind="hermetic-demonstration"]')).toContainText('not actual release evidence')
  await expect(page.locator('[data-endpoint-kind="unbounded"]')).toBeVisible()
  await expect(page.locator('[data-comparison-uncertainty]')).toContainText('0.05')
  await page.locator('[data-comparison-id="hermetic-eligible"] [data-comparison-cell="n11"]').click()
  await expect(page.locator('[data-member-id="T12-H-n11"]')).toBeVisible()
  await page.locator('button[data-comparison-surface="Library-Dossier"]').evaluate((node) => node.click())
  await expect(page.locator('[data-drawer][data-open="true"]')).toHaveCount(0)
  await expect(page.locator('[data-comparison-kind="release-evidence"]')).toBeVisible()
  await expect(page.locator('[data-eligibility-status="not-evaluable"]')).toContainText('inference-not-eligible')
  await page.locator('[data-comparison-id="release-incompatible"] [data-comparison-cell="n00"]').click()
  const shown = await page.locator('[data-numerator] [data-member-id]').allTextContents()
  expect(shown.sort()).toEqual(['T12-R-n00a', 'T12-R-n00b'])
  await expect(page.locator('[data-member-id="T12-H-n11"]')).toHaveCount(0)
})
