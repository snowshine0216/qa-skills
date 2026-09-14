import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'
import { armNextManagerPaint, holdManagerRefresh } from './origins-refresh.mjs'

const expect = baseExpect.configure({ timeout: 8_000 })
let harness
let outputRoot

const originCount = (page) => page.locator('[data-origin-population]')
const rcaKeys = (page) => page.locator('[data-bucket-list] [data-bucket-row] a').allTextContents()
test.beforeAll(async () => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-origins-'))
  harness = await startPersistedServer({ outputRoot, seedOrigins: true })
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('Statistics survives navigation', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Statistics' })).toHaveAttribute('aria-current', 'page')
  await page.locator('[data-split-choice="regression"]').click()
  await expect(page.locator('[data-split-choice="regression"]')).toHaveAttribute('aria-pressed', 'true')
  const population = await page.locator('[data-stat="population"]').innerText()
  const chartTab = await page.locator('[data-chart-tab][aria-pressed="true"]').getAttribute('data-chart-tab')
  await page.locator('[data-rca] button[data-kind="rca"][data-side="all"]').first().click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  const memberIds = await rcaKeys(page)
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await expect(page.getByRole('tab', { name: 'Customer origins' })).toHaveAttribute('aria-current', 'page')
  await page.locator('[data-report-build-choice="25.12"]').click()
  await expect(originCount(page)).toHaveText('67')
  await page.locator('[data-feature-release="25.11"]').click()
  await expect(page.locator('[data-feature-release="25.11"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(originCount(page)).toHaveText('67')
  await page.locator('[data-origin-bucket="earlier-release"]').click()
  await expect(page).toHaveURL(/origin=earlier-release/)
  await page.locator('[data-origin-member-key="BCDA-9507"]').click()
  await expect(page).toHaveURL(/case=BCDA-9507/)
  await page.getByRole('tab', { name: 'Statistics' }).click()
  await expect(page.locator('[data-split-choice="regression"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-stat="population"]')).toHaveText(population)
  if (chartTab) {
    await expect(page.locator(`[data-chart-tab="${chartTab}"]`)).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  expect(await rcaKeys(page)).toEqual(memberIds)
  await page.goto(
    `${harness.url}/?view=investigation&reportBuild=25.12&release=25.11&origin=earlier-release&case=BCDA-9507`,
    { waitUntil: 'domcontentloaded' },
  )
  await expect(page.locator('[data-pinned-case]')).toContainText('BCDA-9507')
  await expect(page).toHaveURL(/reportBuild=25.12/)
  await expect(page).toHaveURL(/release=25.11/)
  await expect(page).not.toHaveURL(/sourceRelease=/)
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await expect(originCount(page)).toHaveText('67')
  await expect(page.locator('[data-feature-release="25.11"]')).toHaveAttribute('aria-pressed', 'true')
})

const openOrigins = async (page) => {
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await expect(page.getByRole('tab', { name: 'Customer origins' })).toHaveAttribute('aria-current', 'page')
  await page.locator('[data-report-build-choice="25.12"]').click()
  await expect(originCount(page)).toHaveText('67')
}

test('earlier bucket to matrix to ticket', async ({ page }) => {
  test.setTimeout(90_000)
  const issueCalls = []
  page.on('request', (request) => {
    if (request.url().includes('/api/issue/')) issueCalls.push(request.url())
  })
  await openOrigins(page)
  await page.locator('[data-origin-bucket="earlier-release"]').click()
  await expect(page.locator('[data-origin-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-origin-member-key]')).toHaveText(['BCDA-8111', 'BCDA-8112', 'BCDA-9507', 'BCED-4705', 'BCIN-6936', 'BCIN-6968'])
  await page.locator('[data-origin-cell][data-source-release="25.08"][data-report-build="25.12"]').click()
  await expect(page).toHaveURL(/sourceRelease=25.08/)
  await expect(page).not.toHaveURL(/origin=/)
  await expect(page.locator('[data-origin-member-key]')).toHaveText(['BCDA-9507', 'BCED-4705'])
  await page.locator('[data-origin-member-key="BCDA-9507"]').click()
  await expect(page.getByRole('tab', { name: 'Investigation' })).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('[data-pinned-case]')).toContainText('BCDA-9507')
  await expect(page.locator('[data-pinned-case]')).toContainText('25.08')
  await expect(page.locator('[data-dossier-not-collected]')).toBeVisible()
  expect(issueCalls).toEqual([])
  await page.locator('[data-back-to-origins]').click()
  await expect(page.getByRole('tab', { name: 'Customer origins' })).toHaveAttribute('aria-current', 'page')
  await expect(originCount(page)).toHaveText('67')
})

test('independent release controls', async ({ page }) => {
  test.setTimeout(90_000)
  await openOrigins(page)
  await page.locator('[data-feature-release="25.11"]').click()
  await expect(page.locator('[data-feature-release="25.11"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(originCount(page)).toHaveText('67')
  await expect(page.locator('[data-origin-findings]')).toHaveAttribute('data-findings-release', '25.11')
  await page.locator('[data-origin-bucket="earlier-release"]').click()
  await expect(page).toHaveURL(/origin=earlier-release/)
  await page.locator('[data-feature-release="25.08"]').click()
  await expect(page.locator('[data-feature-release="25.08"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page).toHaveURL(/origin=earlier-release/)
  await expect(page).toHaveURL(/reportBuild=25.12/)
  await expect(originCount(page)).toHaveText('67')
  await page.locator('[data-origin-cell][data-source-release="25.08"][data-report-build="25.12"]').click()
  await expect(page).toHaveURL(/sourceRelease=25.08/)
  await expect(page).not.toHaveURL(/origin=/)
  await page.locator('[data-origin-bucket="same-release"]').click()
  await expect(page).toHaveURL(/origin=same-release/)
  await expect(page).not.toHaveURL(/sourceRelease=/)
})

test('URL round trip', async ({ page }) => {
  test.setTimeout(90_000)
  const originReads = []
  page.on('request', (request) => {
    if (request.url().includes('/api/origins')) originReads.push(request.url())
  })
  await page.goto(`${harness.url}/?view=nope&origin=bogus`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-invalid-selection]')).toBeVisible()
  expect(originReads).toEqual([])
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await expect(page).toHaveURL(/view=origins/)
  await page.locator('[data-report-build-choice="25.12"]').click()
  await page.locator('[data-origin-bucket="earlier-release"]').click()
  expect(page.url()).toMatch(/origin=earlier-release/)
  await page.goBack()
  await expect(page).not.toHaveURL(/origin=earlier-release/)
  await page.goForward()
  await expect(page).toHaveURL(/origin=earlier-release/)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(originCount(page)).toHaveText('67')
  await expect(page.locator('[data-origin-member-key="BCDA-9507"]')).toBeVisible()
})

test('mobile and keyboard', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await page.getByRole('tab', { name: 'Customer origins' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'Customer origins' })).toHaveAttribute('aria-current', 'page')
  await page.locator('[data-report-build-choice="25.12"]').click()
  await expect(originCount(page)).toHaveText('67')
  const laterPaint = page.locator('[data-feature-release="25.11"]')
  await laterPaint.click()
  await expect(laterPaint).toHaveAttribute('aria-pressed', 'true')
  const release = await holdManagerRefresh(page, '25.11')
  await page.locator('[data-origin-bucket="earlier-release"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-origin-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-origin-drawer-close]')).toBeFocused()
  const waitForPaint = await armNextManagerPaint(page)
  release()
  await waitForPaint()
  await expect(laterPaint).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-origin-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-origin-drawer-close]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-origin-drawer][data-open="true"]')).toHaveCount(0)
  await expect(page.locator('[data-origin-bucket="earlier-release"]')).toBeFocused()
  const overflow = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth <= innerWidth + 1,
    body: document.body.scrollWidth <= innerWidth + 1,
    matrix: Boolean(document.querySelector('[data-origin-matrix-scroll]')),
  }))
  expect(overflow.doc).toBe(true)
  expect(overflow.body).toBe(true)
  expect(overflow.matrix).toBe(true)
})

test('source-only observation is visible', async ({ page }) => {
  test.setTimeout(90_000)
  await openOrigins(page)
  const earlier = page.locator('[data-source-observation][data-observation-origin="earlier-release"]')
  await expect(earlier).toBeVisible()
  await expect(earlier.locator('[data-observation-total]')).toHaveText('67')
  await expect(earlier.locator('[data-observation-contributors] li')).toHaveCount(6)
  await expect(earlier).toContainText('BCDA-9507')
  await expect(page.locator('[data-findings] [data-source-observation]')).toHaveCount(0)
  await earlier.click()
  await expect(page).toHaveURL(/origin=earlier-release/)
  await expect(page.locator('[data-origin-member-key="BCDA-9507"]')).toBeVisible()
})
