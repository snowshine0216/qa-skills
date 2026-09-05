import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { startClerkServer } from './clerk-server.mjs'
import { startFixtureServer } from './fixture-server.mjs'
import { NEVER_OPEN_KEY, PLANTED_INC } from './fixtures/manager.mjs'
import {
  CAPTURE_DIR,
  assertKeysUnclipped,
  assertNoClip,
  assertNoCustomerNamesInKeys,
  bucketReleases,
  bucketStatuses,
  capture,
  openClerk,
  openView,
  prepareCaptureDir,
  rateOf,
  scanAxe,
  scans,
} from './journeys.mjs'

let harness
let clerkHarness

test.beforeAll(async () => {
  await prepareCaptureDir()
  harness = await startFixtureServer()
  clerkHarness = await startClerkServer()
})

test.afterAll(async () => {
  await harness?.close()
  await clerkHarness?.close()
  const notes = scans.flatMap((scan) =>
    scan.violations
      .filter((item) => item.impact !== 'serious' && item.impact !== 'critical')
      .map((item) => ({ journey: scan.journey, ...item })),
  )
  await writeFile(resolve(CAPTURE_DIR, 'axe-notes.json'), `${JSON.stringify(notes, null, 2)}\n`)
})

test.beforeEach(async () => {
  harness.use('majority-labeled')
  await clerkHarness?.reset()
})

const volumeNeverYes = (page) =>
  page.locator('button[data-click][data-kind="volume"][data-release="Never"][data-side="yes"]')

const leadNeverYes = (page) =>
  page.locator('button[data-click][data-kind="leadTime"][data-release="Never"][data-side="yes"]')

test('0-labeled page shows empty rankings and still draws volume', async ({ page }) => {
  test.setTimeout(90_000)
  harness.use('0-labeled')
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await expect(page.getByText('0 labeled; unlabeled 100%').first()).toBeVisible()
  const rankCopy = (await page.locator('[data-rank]').allTextContents()).join(' ')
  expect(rankCopy).not.toMatch(/Unknown/)
  await expect(page.locator('[data-rank="deliverySurface"] button[data-click]')).toHaveCount(0)
  await expect(page.locator('[data-release-series="calendar"] [data-chart="volume"]')).toBeVisible()
  await expect(page.locator('[data-release-series="standing"] [data-chart="volume"]')).toBeVisible()
  await capture(page, 'unlabeled.png')
  await scanAxe(page, '0-labeled')
})

test('majority-labeled standing page at 1440', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  expect(await rateOf(page, 'unlabeled-deliverySurface')).toBeLessThan(0.5)
  expect(await rateOf(page, 'unlabeled-capability')).toBeLessThan(0.5)
  expect(await rateOf(page, 'unlabeled-rcaClass')).toBeLessThan(0.5)
  const headings = await page.locator('main h2').allTextContents()
  expect(headings[0]).toMatch(/Delivery surface/)
  expect(headings[1]).toMatch(/Capability/)
  expect(headings[2]).toMatch(/Customer ranking/)
  expect(headings[3]).toMatch(/Calendar/)
  expect(headings[4]).toMatch(/Standing/)
  expect(headings[5]).toMatch(/RCA/)
  await expect(page.locator('[data-rca] tbody tr')).toHaveCount(7)
  await expect(page.getByRole('heading', { name: /Customer ranking/i })).toBeVisible()
  const html = await page.content()
  expect(html).not.toMatch(/overlay-accept|Accept overlay/i)
  await capture(page, 'manager-desktop.png')
  await scanAxe(page, 'majority-labeled')
})

test('split toggle keeps both grouped-bar sides', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const group = page.locator('[data-split]')
  await expect(group).toHaveAttribute('role', 'group')
  await expect(group).toHaveAttribute('aria-label', 'Chart split')
  await expect(group.getByRole('button', { name: 'Escalated vs not' })).toHaveAttribute('aria-pressed', 'true')
  await expect(group.getByRole('button', { name: 'Regression vs not' })).toHaveAttribute('aria-pressed', 'false')
  const rank = page.locator('[data-rank="deliverySurface"]')
  const yes = rank.locator('button[data-click][data-side="yes"]')
  const no = rank.locator('button[data-click][data-side="no"]')
  const yesCount = await yes.count()
  expect(yesCount).toBeGreaterThan(0)
  expect(await no.count()).toBe(yesCount)
  const before = await yes.locator('.mark-label').first().textContent()
  await group.getByRole('button', { name: 'Regression vs not' }).click()
  await expect(group.getByRole('button', { name: 'Regression vs not' })).toHaveAttribute('aria-pressed', 'true')
  const after = await yes.locator('.mark-label').first().textContent()
  expect(after).not.toEqual(before)
  expect(after).toMatch(/Regression/)
  expect(await yes.count()).toBe(yesCount)
  expect(await no.count()).toBe(yesCount)
})

test('volume bar click lists only that Release', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await volumeNeverYes(page).click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-bucket-list] [data-bucket-row]').first()).toBeVisible()
  const releases = await bucketReleases(page)
  expect(releases.length).toBeGreaterThan(0)
  expect(releases.every((name) => name === 'Never')).toBe(true)
})

test('lead-time bar click lists Done keys only', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await leadNeverYes(page).click()
  await expect(page.locator('[data-bucket-list] [data-bucket-row]').first()).toBeVisible()
  const statuses = await bucketStatuses(page)
  expect(statuses.length).toBeGreaterThan(0)
  expect(statuses.every((status) => status === 'done')).toBe(true)
  await expect(page.locator(`[data-issue-key="${NEVER_OPEN_KEY}"]`)).toHaveCount(0)
})

test('issue detail shows gist or dash and no overlay-accept', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await volumeNeverYes(page).click()
  await page.locator('[data-bucket-list] [data-issue-key]').first().click()
  const detail = page.locator('[data-issue-detail]')
  await expect(detail).toBeVisible()
  await expect(detail.locator('[data-gist]')).toBeVisible()
  const gist = await detail.locator('[data-gist]').innerText()
  expect(gist === '—' || gist.length > 0).toBe(true)
  const text = await detail.innerText()
  expect(text).not.toMatch(/overlay-accept|Accept overlay/)
  expect(await detail.innerHTML()).toMatch(/hasServiceNowCase/)
  await expect(detail.locator('[data-has-service-now]')).toBeVisible()
  await expect(detail.getByRole('button', { name: /overlay-accept|Accept overlay/i })).toHaveCount(0)
})

test('strip population is not a clickable roster', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const population = page.locator('[data-stat="population"]')
  await expect(population).toBeVisible()
  const tag = await population.evaluate((node) => node.tagName)
  expect(tag).not.toBe('BUTTON')
  await population.click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toHaveCount(0)
  await expect(page.locator('[data-bucket-list] [data-bucket-row]')).toHaveCount(0)
})

test('drawer at 1440 keeps keys unclipped', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await volumeNeverYes(page).click()
  await expect(page.locator('[data-issue-key]').first()).toBeVisible()
  await assertKeysUnclipped(page)
  await page.locator('[data-bucket-list] [data-issue-key]').first().click()
  await expect(page.locator('[data-issue-detail]')).toBeVisible()
  await assertNoClip(page)
  await assertKeysUnclipped(page)
  await capture(page, 'drawer-desktop.png', { fullPage: false })
  await scanAxe(page, 'drawer-desktop')
})

test('overlay clerk lists Attention set first and hides planted INC', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  const attention = page.locator('[data-queue="attention"] [data-overlay-key]')
  const rest = page.locator('[data-queue="rest"] [data-overlay-key]')
  await expect(attention).toHaveCount(1)
  await expect(attention.first()).toHaveAttribute('data-overlay-key', 'BCFR-A001')
  await expect(rest.filter({ hasNotText: 'BCFR-A001' }).first()).toBeVisible()
  await expect(page.locator('[data-queue="rest"] [data-overlay-key="BCFR-Z001"]')).toBeVisible()
  await page.locator('[data-overlay-key="BCFR-A001"]').click()
  await expect(page.locator('[data-source-pane]')).toBeVisible()
  expect(await page.locator('[data-source-pane]').innerText()).not.toMatch(/INC0012345/)
  await expect(page.locator('[data-rank]')).toHaveCount(0)
  await expect(page.locator('[data-release-series]')).toHaveCount(0)
  await capture(page, 'clerk.png')
  await scanAxe(page, 'overlay-clerk')
})

test('stamping overlay updates manager ranking without accept chrome', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  await expect(page.locator('[data-overlay-key="BCFR-A001"]')).toHaveAttribute('aria-current', 'true')
  await page.locator('[data-field="deliverySurface"]').fill('Library-Prompt')
  await page.locator('[data-field="capability"]').fill('export')
  await page.locator('[data-field="rcaClass"]').selectOption('missed-test')
  await page.locator('[data-field="rcaGist"]').fill('Coverage missed the export filter.')
  const accept = page.waitForResponse((response) => (
    response.url().includes('/api/overlay/accept') && response.request().method() === 'POST'
  ))
  await page.locator('button[data-accept]').click()
  expect((await accept).status()).toBe(200)
  await openView(page, clerkHarness.url)
  await expect(page.locator('[data-rank="deliverySurface"]')).toContainText('Library-Prompt')
  expect(await page.content()).not.toMatch(/overlay-accept|Accept overlay/i)
  await capture(page, 'manager-after-accept.png')
  await scanAxe(page, 'manager-after-accept')
})

test('rejected gist shows an error and leaves the row unlabeled', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  await page.locator('[data-overlay-key="BCFR-Z001"]').click()
  await expect(page.locator('[data-overlay-key="BCFR-Z001"]')).toHaveAttribute('aria-current', 'true')
  await page.locator('[data-field="rcaClass"]').selectOption('missed-test')
  await page.locator('[data-field="rcaGist"]').fill('see INC0012345')
  await page.locator('button[data-accept]').click()
  await expect(page.locator('[data-accept-error]')).toBeVisible()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-overlay-key="BCFR-Z001"]')).toHaveAttribute('data-unlabeled', 'true')
  const response = await page.request.get(new URL('/api/issue/BCFR-Z001', clerkHarness.url).href)
  expect(await response.json()).toMatchObject({ key: 'BCFR-Z001', rcaClass: null })
})

test('standing Customer ranking shows fixture names and hides planted INC', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const rank = page.locator('[data-rank="customer"]')
  await expect(page.getByRole('heading', { name: /Customer ranking/i })).toBeVisible()
  await expect(rank).toContainText('Acme Fixture Co')
  expect(await page.content()).not.toMatch(new RegExp(PLANTED_INC))
  await capture(page, 'customer-ranking.png')
  await scanAxe(page, 'customer-ranking')
})

test('customer bar click lists that customer keys without a names column', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await page.locator('[data-rank="customer"] button[data-click][data-slug="acme fixture co"]').first().click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-bucket-list] [data-bucket-row]').first()).toBeVisible()
  await assertNoCustomerNamesInKeys(page)
  expect(await page.locator('[data-bucket-list] [data-bucket-row]').count()).toBeGreaterThan(0)
})

test('volume drawer Keys has no names column; Customers is that bucket only', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await volumeNeverYes(page).click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await assertNoCustomerNamesInKeys(page)
  await page.getByRole('button', { name: 'Customers' }).click()
  const customers = page.locator('[data-customer-list]')
  await expect(customers).toBeVisible()
  await expect(customers).toContainText('Acme Fixture Co')
  await expect(customers).toContainText('Beta Fixture')
  await expect(page.locator('[data-bucket-list]')).toHaveCount(0)
  await capture(page, 'customer-breakdown.png', { fullPage: false })
  await scanAxe(page, 'customer-breakdown')
})

test('issue detail shows stripped text, hasServiceNowCase, and a Jira link', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await volumeNeverYes(page).click()
  await page.locator('[data-bucket-list] [data-issue-key]').first().click()
  const detail = page.locator('[data-issue-detail]')
  await expect(detail).toBeVisible()
  await expect(detail.locator('[data-gist]')).toBeVisible()
  expect(await detail.innerHTML()).toMatch(/hasServiceNowCase/)
  await expect(detail.locator('[data-has-service-now]')).toBeVisible()
  await expect(detail.locator('[data-has-service-now]')).toContainText(/Yes|No/)
  await expect(detail.getByText('Affected Customers')).toBeVisible()
  const link = detail.locator('[data-jira-link]')
  await expect(link).toBeVisible()
  expect(await link.getAttribute('href')).toMatch(/^\/browse\//)
  expect(await page.content()).not.toMatch(new RegExp(PLANTED_INC))
  expect(await detail.innerText()).not.toMatch(/overlay-accept|Accept overlay/)
  await capture(page, 'issue-detail.png', { fullPage: false })
  await scanAxe(page, 'issue-detail')
})

test('drawer at 390 keeps keys unclipped', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await openView(page, harness.url)
  await volumeNeverYes(page).click()
  await expect(page.locator('[data-issue-key]').first()).toBeVisible()
  await assertKeysUnclipped(page)
  await page.locator('[data-bucket-list] [data-issue-key]').first().click()
  await expect(page.locator('[data-issue-detail]')).toBeVisible()
  await assertNoClip(page)
  await assertKeysUnclipped(page)
  await capture(page, 'drawer-mobile.png', { fullPage: false })
  await scanAxe(page, 'drawer-mobile')
})
