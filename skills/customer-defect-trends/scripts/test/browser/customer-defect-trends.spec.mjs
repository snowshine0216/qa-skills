import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { CLERK_KEYS, startClerkServer } from './clerk-server.mjs'
import { startFixtureServer } from './fixture-server.mjs'
import { GISTS, NEVER_OPEN_KEY, PLANTED_INC } from './fixtures/manager.mjs'
import { niceMax } from '../../../static/charts/trend-model.mjs'
import {
  CAPTURE_DIR,
  assertKeysUnclipped,
  assertNoClip,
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
let pausedClerkHarness

test.beforeAll(async () => {
  await prepareCaptureDir()
  harness = await startFixtureServer()
  clerkHarness = await startClerkServer()
  pausedClerkHarness = await startClerkServer({ mode: 'paused' })
})

test.afterAll(async () => {
  await harness?.close()
  await clerkHarness?.close()
  await pausedClerkHarness?.close()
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
  await pausedClerkHarness?.reset()
})

const volumeCalendarYes = (page) =>
  page.locator('button[data-click][data-kind="volume"][data-release="26.07"][data-type="all"]')

const leadCalendarYes = (page) =>
  page.locator('button[data-click][data-kind="leadTime"][data-release="26.07"][data-type="all"]')

const openReleasedChanges = async (page) => {
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await expect(page.getByRole('tab', { name: 'Released changes' })).toHaveAttribute('aria-current', 'page')
}

const openCustomerOrigins = async (page) => {
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await expect(page.getByRole('tab', { name: 'Customer origins' })).toHaveAttribute('aria-current', 'page')
}

const isolateReleaseType = async (page, type) => {
  const loc = (chip) => page.locator(`[data-release-type="${chip}"]`)
  if (await loc(type).getAttribute('aria-pressed') !== 'true') await loc(type).click()
  for (const chip of ['all', 'escalated', 'regression']) {
    if (chip === type) continue
    if (await loc(chip).getAttribute('aria-pressed') === 'true') await loc(chip).click()
  }
}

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
  await expect(page.locator('[data-release-series="standing"]')).toHaveCount(0)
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
  expect(headings[4]).toMatch(/RCA/)
  expect(headings.join('\n')).not.toMatch(/Standing/)
  await expect(page.locator('[data-rca] tbody tr')).toHaveCount(7)
  await expect(page.getByRole('heading', { name: /Customer ranking/i })).toBeVisible()
  const html = await page.content()
  expect(html).not.toMatch(/overlay-accept|Accept overlay/i)
  await openReleasedChanges(page)
  await expect(page.getByRole('heading', { name: /Metrics/i })).toBeVisible()
  await expect(page.locator('[data-metrics]')).toBeVisible()
  await openCustomerOrigins(page)
  await expect(page.getByRole('heading', { name: /Findings/i })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Preventive actions/i })).toBeVisible()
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
  await volumeCalendarYes(page).click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-bucket-list] [data-bucket-row]').first()).toBeVisible()
  const releases = await bucketReleases(page)
  expect(releases.length).toBeGreaterThan(0)
  expect(releases.every((name) => name === '26.07')).toBe(true)
  const keyLink = page.locator('[data-bucket-list] [data-bucket-row] a[target="_blank"][rel="noopener noreferrer"]').first()
  await expect(keyLink).toBeVisible()
  const key = (await keyLink.innerText()).trim()
  expect(await keyLink.getAttribute('href')).toBe(`https://strategyagile.atlassian.net/browse/${key}`)
  await expect(page.locator('[data-bucket-list] [data-issue-key]').first()).toHaveText('Details')
})

test('lead-time bar click lists Done keys only', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await page.locator('[data-chart-tab="lead"]').click()
  await leadCalendarYes(page).click()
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
  await volumeCalendarYes(page).click()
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
  await volumeCalendarYes(page).click()
  await expect(page.locator('[data-issue-key]').first()).toBeVisible()
  const drawerWidth = await page.locator('[data-drawer]').evaluate((node) => node.getBoundingClientRect().width)
  expect(drawerWidth).toBeGreaterThan(900)
  const columnWidths = await page.locator('[data-bucket-list] th').evaluateAll((headers) =>
    Object.fromEntries(headers.map((header) => [header.textContent.trim(), header.getBoundingClientRect().width])),
  )
  expect(columnWidths.Summary).toBeGreaterThan(columnWidths.Customer)
  expect(columnWidths.Summary).toBeGreaterThan(columnWidths['Build Number'])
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

test('overlay queue ticket shows preview summary and groups by customer by default', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  await expect(page.locator('[data-overlay-key="BCFR-A001"]')).toContainText('Summary for BCFR-A001')
  await expect(page.locator('.group-h').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Group by customer' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Flat list' }).click()
  await expect(page.getByRole('button', { name: 'Flat list' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.group-h')).toHaveCount(0)
})

test('overlay queue rail scrolls independently of the stamp form', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  const overflowY = await page.locator('.queue-rail').evaluate((node) => getComputedStyle(node).overflowY)
  expect(['auto', 'scroll']).toContain(overflowY)
  const restLast = page.locator('[data-queue="rest"] [data-overlay-key]').last()
  await expect(restLast).toBeVisible()
  const key = await restLast.getAttribute('data-overlay-key')
  await restLast.click()
  await expect(page.locator(`[data-overlay-key="${key}"]`).first()).toHaveAttribute('aria-current', 'true')
  const form = page.locator('[data-overlay-form]')
  await expect(form).toBeVisible()
  const intersects = await form.evaluate((node) => {
    const box = node.getBoundingClientRect()
    return box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth
  })
  expect(intersects).toBe(true)
})

test('overlay form is prefilled from the draft and stamps without typing', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  await expect(page.locator('[data-overlay-key="BCFR-A001"]')).toHaveAttribute('aria-current', 'true')
  await expect(page.locator('[data-draft-missing]')).toHaveCount(0)
  await expect(page.locator('[data-field="deliverySurface"]')).toHaveValue('Library-Prompt')
  await expect(page.locator('[data-field="capability"]')).toHaveValue('export')
  await expect(page.locator('[data-field="rcaClass"]')).toHaveValue('missed-test')
  await expect(page.locator('[data-field="rcaGist"]')).toHaveValue('Coverage missed the export filter.')
  const accept = page.waitForResponse((response) => (
    response.url().includes('/api/overlay/accept') && response.request().method() === 'POST'
  ))
  await page.locator('button[data-accept]').click()
  expect((await accept).status()).toBe(200)
})

test('overlay form shows draft-missing when the selected item has no draft', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  await page.locator('[data-overlay-key="BCFR-Z001"]').click()
  await expect(page.locator('[data-overlay-key="BCFR-Z001"]')).toHaveAttribute('aria-current', 'true')
  await expect(page.locator('[data-draft-missing]')).toBeVisible()
  await expect(page.locator('[data-draft-missing]')).toContainText('draft-overlays')
  await expect(page.locator('[data-draft-missing]')).toContainText('--resume')
  await expect(page.locator('[data-field="deliverySurface"]')).toHaveValue('')
  await expect(page.locator('[data-field="capability"]')).toHaveValue('')
})

test('stamping overlay updates manager ranking without accept chrome', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, clerkHarness.url)
  await expect(page.locator('[data-rank="deliverySurface"]')).toContainText('Library-Prompt')
  expect(await page.content()).not.toMatch(/overlay-accept|Accept overlay/i)
  await openClerk(page, clerkHarness.url)
  await expect(page.locator('[data-overlay-key="BCFR-A001"]')).toHaveAttribute('aria-current', 'true')
  await page.locator('[data-field="deliverySurface"]').fill('Library-Report')
  await page.locator('[data-field="capability"]').fill('export')
  await page.locator('[data-field="rcaClass"]').selectOption('missed-test')
  await page.locator('[data-field="rcaGist"]').fill('Coverage missed the export filter.')
  const accept = page.waitForResponse((response) => (
    response.url().includes('/api/overlay/accept') && response.request().method() === 'POST'
  ))
  await page.locator('button[data-accept]').click()
  expect((await accept).status()).toBe(200)
  await openView(page, clerkHarness.url)
  await expect(page.locator('[data-rank="deliverySurface"]')).toContainText('Library-Report')
  await expect(page.locator('[data-rank="deliverySurface"]')).not.toContainText('Library-Prompt')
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

test('customer ranking stays Done / not Done after the page split changes', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const rank = page.locator('[data-rank="customer"]')
  await expect(rank).toContainText('Done')
  await expect(rank).toContainText('not Done')
  await page.locator('[data-split]').getByRole('button', { name: 'Regression vs not' }).click()
  await expect(rank).toContainText('Done')
  expect(await rank.innerText()).not.toMatch(/Regression/)
  await expect(page.locator('[data-rank="deliverySurface"]')).toContainText('Regression')
})

test('customer Done bar lists done keys and not Done lists the rest', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const rank = page.locator('[data-rank="customer"]')
  await rank.locator('button[data-click][data-slug="acme fixture co"][data-side="yes"]').click()
  await expect(page.locator('[data-bucket-list] [data-bucket-row]').first()).toBeVisible()
  const doneStatuses = await bucketStatuses(page)
  expect(doneStatuses.length).toBeGreaterThan(0)
  expect(doneStatuses.every((status) => status === 'done')).toBe(true)
  const noBar = rank.locator('button[data-click][data-slug="acme fixture co"][data-side="no"]')
  const noCount = Number((await noBar.locator('.mark-label').innerText()).match(/(\d+)\s*$/)?.[1] ?? 0)
  if (noCount > 0) {
    await page.locator('[data-drawer-close]').click()
    await noBar.click()
    await expect(page.locator('[data-bucket-list] [data-bucket-row][data-status="open"]').first()).toBeVisible()
    const openStatuses = await bucketStatuses(page)
    expect(openStatuses.length).toBeGreaterThan(0)
    expect(openStatuses.every((status) => status !== 'done')).toBe(true)
  }
})

test('customer bar click lists that customer keys with a Customer column', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await page.locator('[data-rank="customer"] button[data-click][data-slug="acme fixture co"]').first().click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-bucket-list] [data-bucket-row]').first()).toBeVisible()
  await expect(page.locator('[data-bucket-list] thead')).toContainText('Customer')
  await expect(page.locator('[data-bucket-list]')).toContainText('Acme Fixture Co')
  expect(await page.locator('[data-bucket-list] [data-bucket-row]').count()).toBeGreaterThan(0)
})

test('volume drawer Keys shows Summary; Customers is that bucket only', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await volumeCalendarYes(page).click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-bucket-list] thead')).toContainText('Summary')
  await expect(page.locator('[data-bucket-list]')).toContainText('Summary for')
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
  await volumeCalendarYes(page).click()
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
  const key = await detail.locator('h2[data-issue-key]').getAttribute('data-issue-key')
  expect(await link.getAttribute('href')).toBe(`https://strategyagile.atlassian.net/browse/${key}`)
  expect(await link.getAttribute('target')).toBe('_blank')
  expect(await link.getAttribute('rel')).toBe('noopener noreferrer')
  expect(await page.content()).not.toMatch(new RegExp(PLANTED_INC))
  expect(await detail.innerText()).not.toMatch(/overlay-accept|Accept overlay/)
  await capture(page, 'issue-detail.png', { fullPage: false })
  await scanAxe(page, 'issue-detail')
})

test('Stage 1 exposes accepted, proposed, and unresolved outcomes with qualified metrics', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/manager', async (route) => {
    const response = await route.fetch()
    const projection = await response.json()
    await route.fulfill({
      response,
      json: {
        ...projection,
        features: {
          release: '25.12',
          releases: ['25.12'],
          rows: [
            { key: 'FEAT-ACCEPTED', summary: 'Accepted link', release: '25.12', outcome: 'escape' },
            { key: 'FEAT-PROPOSED', summary: 'Draft link', release: '25.12', outcome: 'proposed-escape' },
            { key: 'FEAT-UNKNOWN', summary: 'No resolved link', release: '25.12', outcome: 'unresolved' },
          ],
        },
        analytics: {
          ...projection.analytics,
          metrics: [
            {
              metricId: 'changes-with-observed-escapes', status: 'computed', value: 2,
              unit: 'features', eligibility: 'accepted-and-outcome-eligible',
              reason: '29 unresolved features remain outside the eligible outcome population',
              numeratorCount: 2, denominatorCount: 2,
            },
            {
              metricId: 'delivered-code-churn', status: 'computed', value: 154850,
              unit: 'LOC', eligibility: 'captured-feature-linked-prs',
              reason: 'captured evidence is not a delivered-diff measure', numeratorCount: 30, denominatorCount: 31,
            },
            {
              metricId: 'time-to-first-observed-customer-escape', status: 'withheld', value: null,
              unit: 'days', eligibility: 'not-evaluable', reason: 'unresolved outcomes',
              numeratorCount: 2, denominatorCount: 31,
            },
          ],
        },
      },
    })
  })
  await openView(page, harness.url)
  await openReleasedChanges(page)
  const features = page.locator('[data-feature-details]')
  await expect(features).toBeVisible()
  await expect(features.getByRole('columnheader', { name: 'Accepted outcome' })).toBeVisible()
  await expect(features.locator('[data-feature-outcome="accepted"]')).toHaveText('Escape')
  await expect(features.locator('[data-feature-outcome="proposed"]')).toHaveText('Proposed escape')
  await expect(features.locator('[data-feature-outcome="unknown"]')).toHaveText('Unresolved')
  await expect(page.locator('[data-metrics]')).toContainText('accepted-and-outcome-eligible')
  await expect(page.locator('[data-metrics]')).toContainText('Captured Feature-linked PR churn')
  await expect(page.locator('[data-metrics]')).toContainText('captured-feature-linked-prs')
  await expect(page.locator('[data-metrics]')).toContainText('days')
  await expect(page.locator('[data-metrics]')).toContainText('not-evaluable')
  await expect(page.locator('[data-metrics]')).not.toContainText('100%')
  await capture(page, 'stage1-outcomes-and-metrics.png')
})

test('release selection reloads one coherent bundle without falling back', async ({ page }) => {
  test.setTimeout(90_000)
  const base = await (await fetch(`${harness.url}/api/manager`)).json()
  const metric = base.analytics.metrics[0]
  const selected = (release, value, availability = 'full-inventory') => ({
    ...base,
    featureRelease: release,
    availability,
    bundleVersion: availability === 'full-inventory' ? `bundle-${release}` : null,
    analytics: availability === 'full-inventory'
      ? { ...base.analytics, metrics: [{ ...metric, value }] }
      : { metrics: [], overlap: null, findings: [], investigation: null, prevention: null },
    features: availability === 'full-inventory'
      ? {
        ...(base.features ?? {}),
        release,
        releases: ['25.12', '25.11', '25.08'],
        rows: [{ key: `FEAT-${release}`, summary: 'fixture Feature', release, defectKeys: [], prs: [], outcome: 'unresolved' }],
      }
      : { release, releases: ['25.12', '25.11', '25.08'], rows: [], availability },
  })
  const requests = []
  await page.route('**/api/manager*', async (route) => {
    const release = new URL(route.request().url()).searchParams.get('release') ?? '25.12'
    requests.push(`manager:${release}`)
    const body = release === '25.11' ? selected(release, 11) : release === '25.08'
      ? selected(release, null, 'not-collected') : selected(release, 12)
    await route.fulfill({ json: body })
  })
  await page.route('**/api/metrics/**', async (route) => {
    const release = new URL(route.request().url()).searchParams.get('release')
    requests.push(`metric:${release}`)
    await route.fulfill({ json: { metricId: metric.metricId, membership: { numeratorIds: [`C-${release}`], denominatorIds: [] } } })
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await openReleasedChanges(page)
  await page.locator('[data-feature-release="25.11"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('FEAT-25.11')
  await expect(page.locator('[data-metrics]')).toContainText('11')
  await page.locator(`button[data-metric-id="${metric.metricId}"]`).click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await page.locator('[data-drawer-close]').click()
  await page.locator('[data-feature-release="25.08"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('not collected')
  await expect(page.locator('[data-metrics] tbody tr')).toHaveCount(0)
  await capture(page, 'release-switch-uncollected.png')
  await page.locator('[data-feature-release="25.11"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('FEAT-25.11')
  expect(requests).toEqual(expect.arrayContaining([
    'manager:25.11', 'manager:25.08', 'metric:25.11',
  ]))
  await capture(page, 'release-switch-restored.png')
  await page.locator('[data-feature-release="25.08"]').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('[data-feature-details]')).toContainText('not collected')
  await expect(page.locator('[data-feature-release="25.11"]')).toBeVisible()
  await capture(page, 'release-switch-uncollected-mobile.png')
  await page.locator('[data-feature-release="25.11"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('FEAT-25.11')
  await capture(page, 'release-switch-restored-mobile.png')
})

test('customer-source lineage keeps source kinds and release states visible in the browser', async ({ page }) => {
  const base = await (await fetch(`${harness.url}/api/manager`)).json()
  await page.route('**/api/manager*', async (route) => {
    await route.fulfill({ json: {
      ...base,
      features: {
        release: '25.12',
        releases: ['25.12'],
        rows: [{ key: 'FEAT-12', summary: 'Feature', release: '25.12', defectKeys: [], outcome: 'unresolved' }],
        customerSources: [
          { key: 'C-FEATURE', reportBuild: '25.12', state: 'earlier-release', source: { kind: 'feature', id: 'FEAT-11', release: '25.11' } },
          { key: 'C-DEFECT', reportBuild: '25.12', state: 'earlier-release', source: { kind: 'defect', id: 'DE123', release: '25.08' } },
          { key: 'C-OTHER', reportBuild: '25.12', state: 'source-release-unknown', source: { kind: 'other', id: 'rollout', release: null } },
          { key: 'C-UNKNOWN', reportBuild: '25.12', state: 'unknown', source: null },
          { key: 'C-LATER', reportBuild: '25.12', state: 'later-label', source: { kind: 'feature', id: 'FEAT-13', release: '25.13' } },
        ],
      },
    } })
  })
  await openView(page, harness.url)
  await openReleasedChanges(page)
  const lineage = page.locator('[data-customer-source-lineage]')
  await expect(lineage).toContainText('Feature FEAT-11 · 25.11')
  await expect(lineage).toContainText('Defect DE123 · 25.08')
  await expect(lineage).toContainText('Other rollout')
  await expect(lineage).toContainText('Unknown source')
  await expect(lineage).toContainText('Later label')
  await expect(lineage).not.toContainText('Feature DE123')
})

test('failed release reload restores the prior release without a page error', async ({ page }) => {
  const base = await (await fetch(`${harness.url}/api/manager`)).json()
  const errors = []
  const requests = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/api/manager*', async (route) => {
    const release = new URL(route.request().url()).searchParams.get('release') ?? '25.12'
    requests.push(release)
    if (release === '25.08') {
      await route.fulfill({ status: 503, contentType: 'text/plain', body: 'release bundle unavailable' })
      return
    }
    await route.fulfill({ json: {
      ...base,
      featureRelease: release,
      features: {
        ...base.features,
        release,
        releases: ['25.12', '25.11', '25.08'],
        rows: [{ key: `FEAT-${release}`, summary: 'fixture Feature', release, outcome: 'unresolved' }],
      },
    } })
  })
  await openView(page, harness.url)
  await openReleasedChanges(page)
  await page.locator('[data-feature-release="25.11"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('FEAT-25.11')
  await page.locator('[data-feature-release="25.08"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('FEAT-25.11')
  await expect(page.locator('[data-feature-release="25.11"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-feature-release="25.08"]')).toHaveAttribute('aria-pressed', 'false')
  await capture(page, 'release-switch-error-restored.png')
  await page.locator('[data-feature-release="25.08"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-feature-details]')).toContainText('FEAT-25.11')
  await page.locator('[data-feature-release="25.11"]').click()
  expect(requests.filter((release) => release === '25.11')).toHaveLength(1)
  await page.waitForTimeout(50)
  expect(errors).toEqual([])
})

test('Stage 7 release switch pins scoped metric members and retains keyboard/mobile unknown state', async ({ page }) => {
  const base = await (await fetch(`${harness.url}/api/manager`)).json()
  const metric = base.analytics.metrics[0]
  await page.route('**/api/manager*', async (route) => {
    const release = new URL(route.request().url()).searchParams.get('release') ?? '25.12'
    const unavailable = release === '25.08'
    await route.fulfill({ json: {
      ...base, featureRelease: release, availability: unavailable ? 'not-collected' : 'full-inventory',
      analytics: unavailable ? { metrics: [] } : { ...base.analytics, metrics: [{ ...metric, value: release === '25.11' ? 11 : 12 }] },
      features: unavailable
        ? { release, releases: ['25.12', '25.11', '25.08'], rows: [], availability: 'not-collected' }
        : { release, releases: ['25.12', '25.11', '25.08'], rows: [{ key: `NON-FEATURE-${release}`, release, summary: 'Older lineage', outcome: 'unresolved' }] },
      evidence: unavailable ? { ledgers: null, attempts: null, findings: null, prevention: null } : { ledgers: { release }, attempts: { release }, findings: { release }, prevention: { release } },
    } })
  })
  await page.route('**/api/metrics/**', async (route) => {
    const release = new URL(route.request().url()).searchParams.get('release')
    await route.fulfill({ json: { metricId: metric.metricId, membership: { numeratorIds: [`member-${release}`], denominatorIds: [`control-${release}`] } } })
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await openView(page, harness.url)
  await openReleasedChanges(page)
  await page.locator('[data-feature-release="25.11"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-feature-details]')).toContainText('NON-FEATURE-25.11')
  await page.locator(`button[data-metric-id="${metric.metricId}"]`).click()
  await expect(page.locator('[data-drawer]')).toContainText('member-25.11')
  await page.locator('[data-drawer-close]').click()
  await page.locator('[data-feature-release="25.08"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('not collected')
  await expect(page.locator('body')).not.toHaveCSS('overflow-x', 'scroll')
})

test('calendar tabs switch the chronological trend title', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const trend = page.locator('[data-trend]')
  await expect(trend).toBeVisible()
  await expect(trend).toHaveAttribute('aria-label', 'Volume — chronological trend')
  const axisText = await page.locator('[data-trend] text').allTextContents()
  expect(axisText.some((value) => /^\d+$/.test(value.trim()))).toBe(true)
  const projection = await page.evaluate(async () => (await fetch('/api/manager')).json())
  const generatedMax = Math.max(
    ...projection.releases.calendar.buckets.map((bucket) => bucket.generated ?? 0),
  )
  const fixedMax = Math.max(
    ...projection.releases.calendar.buckets.map((bucket) => bucket.volume ?? 0),
  )
  await expect(page.locator('[data-trend-axis="count"]')).toHaveAttribute(
    'data-axis-max',
    String(niceMax(Math.max(generatedMax, fixedMax))),
  )
  expect(String(niceMax(Math.max(generatedMax, fixedMax)))).not.toBe('150')
  await page.locator('[data-chart-tab="lead"]').click()
  await expect(page.locator('[data-trend]')).toHaveAttribute(
    'aria-label',
    'Fix lead time — chronological trend',
  )
})

test('calendar type chips default to all three and isolate Escalated series', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await expect(page.locator('[data-chart-tab="volume"]')).toBeVisible()
  await expect(page.locator('[data-chart-tab="lead"]')).toBeVisible()
  await expect(page.locator('[data-chart-tab="regression"]')).toHaveCount(0)
  for (const type of ['all', 'escalated', 'regression']) {
    await expect(page.locator(`[data-release-type="${type}"]`)).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(page.locator('[data-volume-metric="generated"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-volume-metric="fixed"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('circle.trend-hit[data-series="generated-all"]').first()).toBeVisible()
  await page.locator('[data-release-type="all"]').click()
  await page.locator('[data-release-type="regression"]').click()
  await expect(page.locator('[data-release-type="escalated"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-release-type="all"]')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('[data-release-type="regression"]')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('circle.trend-hit[data-series="generated-all"]')).toHaveCount(0)
  await expect(page.locator('circle.trend-hit[data-series="generated-regression"]')).toHaveCount(0)
  await expect(page.locator('circle.trend-hit[data-series="fixed-all"]')).toHaveCount(0)
  const escalated = page.locator('circle.trend-hit[data-series="generated-escalated"]').first()
  await expect(escalated).toBeVisible()
  const bucketResponse = page.waitForResponse((response) => (
    new URL(response.url()).pathname === '/api/manager/bucket'
  ))
  await escalated.click()
  const params = new URL((await bucketResponse).url()).searchParams
  expect(params.get('kind')).toBe('generated')
  expect(params.get('split')).toBe('escalated')
  expect(params.get('side')).toBe('yes')
})

test('hovering and focusing trend points shows their release, series, and value', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/manager', async (route) => {
    const response = await route.fetch()
    const projection = await response.json()
    const calendar = projection.releases.calendar
    await route.fulfill({
      response,
      json: {
        ...projection,
        releases: {
          ...projection.releases,
          calendar: {
            ...calendar,
            buckets: calendar.buckets.map((bucket) => (
              bucket.name === '25.10' ? { ...bucket, generated: 103 } : bucket
            )),
          },
        },
      },
    })
  })
  await openView(page, harness.url)
  const fixed = page.locator('circle.trend-hit[data-series="fixed-all"][data-release="26.07"]')
  const fixedNode = await fixed.elementHandle()
  await fixed.hover()
  expect(await fixedNode.evaluate((node) => node.isConnected)).toBe(true)
  await expect(page.locator('[data-trend-tooltip]')).toContainText('26.07')
  await expect(page.locator('[data-trend-tooltip]')).toContainText('Release assignment (All) 43')
  const generated = page.locator('circle.trend-hit[data-series="generated-all"][data-release="25.10"]')
  const generatedNode = await generated.elementHandle()
  await generated.hover()
  await expect(page.locator('[data-trend-tooltip]')).toContainText('25.10')
  await expect(page.locator('[data-trend-tooltip]')).toContainText('Report-build (All) 103')
  const tooltipBounds = await page.locator('[data-trend-tooltip]').evaluate((tooltip) => {
    const frame = tooltip.closest('svg').viewBox.baseVal
    const transform = tooltip.getAttribute('transform').match(/translate\(([-\d.]+) ([-\d.]+)\)/)
    const panel = tooltip.querySelector('rect')
    const x = Number(transform[1]) + Number(panel.getAttribute('x'))
    const y = Number(transform[2]) + Number(panel.getAttribute('y'))
    const width = Number(panel.getAttribute('width'))
    const height = Number(panel.getAttribute('height'))
    return {
      left: x,
      right: x + width,
      top: y,
      bottom: y + height,
      frameLeft: frame.x,
      frameRight: frame.x + frame.width,
      frameTop: frame.y,
      frameBottom: frame.y + frame.height,
    }
  })
  expect(tooltipBounds.left).toBeGreaterThanOrEqual(tooltipBounds.frameLeft - 0.5)
  expect(tooltipBounds.right).toBeLessThanOrEqual(tooltipBounds.frameRight + 0.5)
  expect(tooltipBounds.top).toBeGreaterThanOrEqual(tooltipBounds.frameTop - 0.5)
  expect(tooltipBounds.bottom).toBeLessThanOrEqual(tooltipBounds.frameBottom + 0.5)
  await generated.focus()
  expect(await generatedNode.evaluate((node) => node.isConnected && document.activeElement === node)).toBe(true)
  await expect(page.locator('[data-trend-tooltip]')).toContainText('25.10')
  await expect(page.locator('[data-trend-tooltip]')).toContainText('Report-build (All) 103')
  const laterFixed = page.locator('circle.trend-hit[data-series="fixed-all"][data-release="26.08"]')
  const laterFixedNode = await laterFixed.elementHandle()
  await laterFixed.hover()
  expect(await laterFixedNode.evaluate((node) => node.isConnected)).toBe(true)
  expect(await generatedNode.evaluate((node) => document.activeElement === node)).toBe(true)
  await expect(page.locator('[data-trend-tooltip]')).toContainText('26.08')
  await expect(page.locator('[data-trend-tooltip]')).toContainText('Release assignment (All) 30')
  await generated.evaluate((node) => node.blur())
  await page.locator('.masthead').hover()
  await expect(page.locator('[data-trend-tooltip]')).toHaveCount(0)
})

test('visible trend coordinates activate their matching series', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.route('**/api/manager', async (route) => {
    const response = await route.fetch()
    const projection = await response.json()
    const calendar = projection.releases.calendar
    await route.fulfill({
      response,
      json: {
        ...projection,
        releases: {
          ...projection.releases,
          calendar: {
            ...calendar,
            buckets: calendar.buckets.map((bucket) => (
              bucket.name === '25.10' ? { ...bucket, generated: 103 } : bucket
            )),
          },
        },
      },
    })
  })
  await openView(page, harness.url)
  const misaligned = await page.locator('[data-trend]').evaluate((trend) => {
    const dots = [...trend.querySelectorAll('circle.trend-dot')]
    return dots.flatMap((dot) => {
      const selector = [
        `circle.trend-hit[data-series="${dot.dataset.series}"]`,
        `[data-release="${dot.dataset.release}"]`,
        `[data-trend-point="${dot.dataset.trendPoint}"]`,
      ].join('')
      const hit = trend.querySelector(selector)
      return hit && hit.getAttribute('cx') === dot.getAttribute('cx')
        && hit.getAttribute('cy') === dot.getAttribute('cy')
        ? []
        : [`${dot.dataset.series}/${dot.dataset.release}`]
    })
  })
  expect(misaligned).toEqual([])
  const dot = page.locator('circle.trend-dot[data-series="generated-all"][data-release="25.10"]')
  await dot.scrollIntoViewIfNeeded()
  const bounds = await dot.boundingBox()
  const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
  await page.mouse.move(point.x, point.y)
  await expect(page.locator('[data-trend-tooltip]')).toContainText('Report-build (All) 103')
  const bucketResponse = page.waitForResponse((response) => (
    new URL(response.url()).pathname === '/api/manager/bucket'
  ))
  await page.mouse.click(point.x, point.y)
  expect(new URL((await bucketResponse).url()).searchParams.get('kind')).toBe('generated')
})

test('nearby natural trend points activate the visible point under the pointer', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await page.locator('[data-release-type="escalated"]').click()
  await page.locator('[data-release-type="regression"]').click()
  const generated = page.locator(
    'circle.trend-dot[data-series="generated-all"][data-release="26.10"]',
  )
  await generated.scrollIntoViewIfNeeded()
  const bounds = await generated.boundingBox()
  const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
  await page.mouse.move(point.x, point.y)
  await expect(page.locator('[data-trend-tooltip]')).toContainText('26.10')
  await expect(page.locator('[data-trend-tooltip]')).toContainText('Report-build (All) 0')
  const bucketResponse = page.waitForResponse((response) => (
    new URL(response.url()).pathname === '/api/manager/bucket'
  ))
  await page.mouse.click(point.x, point.y)
  expect(new URL((await bucketResponse).url()).searchParams.get('kind')).toBe('generated')
})

test('keyboard trend drilldown focuses Close and restores the exact point', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const selector = 'circle.trend-hit[data-series="fixed-all"][data-release="26.07"]'
  await page.locator(selector).focus()
  await page.keyboard.press('Enter')
  const drawer = page.locator('[data-drawer][data-open="true"]')
  await expect(drawer).toHaveAttribute('role', 'dialog')
  await expect(drawer).toHaveAttribute('aria-modal', 'true')
  const close = drawer.locator('[data-drawer-close]').first()
  await expect(close).toBeFocused()
  await close.press('Enter')
  await expect(page.locator('[data-drawer][data-open="false"]')).toBeHidden()
  await expect(page.locator(selector)).toBeFocused()
})

const trendCases = [
  { tab: 'volume', series: 'generated-all', label: 'Report-build (All)', release: '25.10' },
  { tab: 'volume', series: 'fixed-all', label: 'Release assignment (All)', release: '26.07' },
  { tab: 'lead', series: 'median-all', label: 'Median (All)', release: '26.07' },
  { tab: 'lead', series: 'p75-all', label: 'p75 (All)', release: '26.07' },
  { tab: 'lead', series: 'median-escalated', label: 'Median (Escalated)', release: '26.07', escalated: 'Yes' },
]

const opensTrendBucket = async (page, item) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await expect(page.locator('[data-chart-tab="regression"]')).toHaveCount(0)
    await page.locator(`[data-chart-tab="${item.tab}"]`).click()
    await isolateReleaseType(page, item.series.split('-').at(-1))
    const point = page.locator(
      `circle.trend-hit[data-series="${item.series}"][data-release="${item.release}"]`,
    )
    const value = Number((await point.getAttribute('aria-label')).match(/([\d.]+)$/)?.[1])
    expect(value).toBeGreaterThan(0)
    await point.hover()
    await expect(page.locator('[data-trend-tooltip]')).toContainText(item.release)
    await expect(page.locator('[data-trend-tooltip]')).toContainText(`${item.label} ${value}`)
    await point.click()
    await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
    await expect(page.locator('[data-bucket-list] [data-bucket-row]').first()).toBeVisible()
    if (item.series.startsWith('generated')) {
      await expect(page.locator('[data-bucket-list] tbody')).toContainText('MicroStrategy ONE October 2025')
    } else {
      expect((await bucketReleases(page)).every((release) => release === item.release)).toBe(true)
    }
    if (item.tab === 'lead') {
      expect((await bucketStatuses(page)).every((status) => status === 'done')).toBe(true)
    }
    if (item.escalated) {
      const values = await page.locator('[data-bucket-row] td:nth-child(7)').allTextContents()
      expect(values.every((valueText) => valueText.trim() === item.escalated)).toBe(true)
    }
    await page.locator('[data-drawer-close]').click()
}

for (const item of trendCases) {
  test(`trend ${item.series} opens its matching nonzero bucket`, async ({ page }) => {
    test.setTimeout(30_000)
    await opensTrendBucket(page, item)
  })
}

test('calendar tabs use tracked releases from 25.10 through 26.10 with no patch', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const volumeLabels = await page.locator('[data-trend] text').allTextContents()
  expect(volumeLabels).not.toContain('25.09')
  expect(volumeLabels).not.toContain('25.12.01')
  expect(volumeLabels).not.toContain('26.12')
  expect(volumeLabels).toContain('25.10')
  expect(volumeLabels).toContain('26.10')
  await page.locator('[data-chart-tab="lead"]').click()
  const trendLabels = await page.locator('[data-trend] text').allTextContents()
  expect(trendLabels).not.toContain('25.09')
  expect(trendLabels).not.toContain('25.12.01')
  expect(trendLabels).not.toContain('26.10.01')
  expect(trendLabels).not.toContain('26.12')
  expect(trendLabels).toContain('25.10')
  expect(trendLabels).toContain('26.10')
  const detailLabels = await page.locator('[data-chart="leadTime"] .chart-row > .name').allTextContents()
  expect(detailLabels[0]).toBe('25.10')
  expect(detailLabels.at(-1)).toBe('26.10')
  const days = await page.locator('[data-chart="leadTime"] .lead-nums').allTextContents()
  expect(days.length).toBeGreaterThan(0)
  expect(days.every((value) => /^\d+\.\d \/ \d+\.\d$/.test(value.trim()))).toBe(true)
})

test('bar plots start immediately after their compact labels', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const gaps = await page.locator('.mark:has(.bar-svg), .mark:has(.lead-svg)').evaluateAll((marks) =>
    marks.slice(0, 12).map((mark) => {
      const label = mark.querySelector('.mark-label').getBoundingClientRect()
      const plot = mark.querySelector('svg').getBoundingClientRect()
      return plot.left - label.right
    }),
  )
  expect(gaps.length).toBeGreaterThan(0)
  expect(gaps.every((gap) => gap >= 0 && gap < 24)).toBe(true)
})

test('clicking RCA class missed-test opens the bucket list with Summary', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await page.locator(
    'button[data-click][data-kind="rca"][data-rca-class="missed-test"][data-side="all"]',
  ).click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  await expect(page.locator('[data-bucket-list] thead')).toContainText('Summary')
})

test('clicking RCA class missed-test with draft-only fixture lists draft keys', async ({ page }) => {
  test.setTimeout(90_000)
  harness.use('draft-filled')
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await page.locator(
    'button[data-click][data-kind="rca"][data-rca-class="missed-test"][data-side="all"]',
  ).click()
  const rows = page.locator('[data-bucket-list] [data-bucket-row]')
  await expect(rows.first()).toBeVisible()
  expect(await rows.count()).toBeGreaterThanOrEqual(1)
  await rows.first().locator('[data-issue-key]').click()
  const gist = page.locator('[data-issue-detail] [data-gist]')
  await expect(gist).toBeVisible()
  await expect(gist).toHaveText(GISTS['missed-test'])
  await expect(gist).not.toHaveText('—')
})

test('drawer at 390 keeps keys unclipped', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await openView(page, harness.url)
  await volumeCalendarYes(page).click()
  await expect(page.locator('[data-issue-key]').first()).toBeVisible()
  const visibleHeaders = await page.locator('[data-bucket-list] th').evaluateAll((headers) => (
    headers
      .filter((header) => getComputedStyle(header).display !== 'none' && header.getBoundingClientRect().width > 0)
      .map((header) => header.textContent.trim())
  ))
  expect(visibleHeaders).toEqual(['Key', 'Summary'])
  const columnWidths = await page.locator('[data-bucket-list] th').evaluateAll((headers) => (
    headers.slice(0, 2).map((header) => header.getBoundingClientRect().width)
  ))
  const visibleWidth = columnWidths[0] + columnWidths[1]
  expect(columnWidths[0] / visibleWidth).toBeGreaterThan(0.25)
  expect(columnWidths[0] / visibleWidth).toBeLessThan(0.31)
  await expect(page.locator('[data-bucket-list] [data-issue-key]').first()).toBeVisible()
  await assertKeysUnclipped(page)
  await page.locator('[data-bucket-list] [data-issue-key]').first().click()
  await expect(page.locator('[data-issue-detail]')).toBeVisible()
  await assertNoClip(page)
  await assertKeysUnclipped(page)
  await capture(page, 'drawer-mobile.png', { fullPage: false })
  await scanAxe(page, 'drawer-mobile')
})

test('trend at 390 scrolls locally at readable geometry without page overflow', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await openView(page, harness.url)
  const scroll = page.locator('[data-trend-scroll]')
  await scroll.scrollIntoViewIfNeeded()
  const geometry = await scroll.evaluate((container) => {
    const trend = container.querySelector('[data-trend]')
    const points = [...trend.querySelectorAll('.trend-hit[data-series="generated-all"]')]
      .slice(0, 2)
      .map((point) => point.getBoundingClientRect().x + point.getBoundingClientRect().width / 2)
    return {
      clientWidth: container.clientWidth,
      scrollWidth: container.scrollWidth,
      trendWidth: trend.getBoundingClientRect().width,
      overflowX: getComputedStyle(container).overflowX,
      pointGap: points[1] - points[0],
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })
  expect(geometry.overflowX).toBe('auto')
  expect(geometry.clientWidth).toBeLessThan(geometry.scrollWidth)
  expect(geometry.trendWidth).toBeGreaterThanOrEqual(1040)
  expect(geometry.pointGap).toBeGreaterThanOrEqual(28)
  expect(geometry.pageOverflow).toBeLessThanOrEqual(1)
  await scroll.evaluate((container) => { container.scrollLeft = 180 })
  expect(await scroll.evaluate((container) => container.scrollLeft)).toBeGreaterThan(0)
})

test('clerk evidence packet distinguishes exact-test-not-run from coverage absence', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  await page.locator(`[data-overlay-key="${CLERK_KEYS.exactTest}"]`).click()
  await expect(page.locator('[data-testing-gap]')).toContainText(/exact test not run/i)
  await expect(page.locator('[data-testing-gap]')).toContainText(/not coverage absence/i)
  await capture(page, 'clerk-evidence-exact-test.png')
  await page.locator(`[data-overlay-key="${CLERK_KEYS.coverageAbsence}"]`).click()
  await expect(page.locator('[data-testing-gap]')).toContainText(/coverage absence/i)
  await expect(page.locator('[data-testing-gap]')).not.toContainText(/exact test not run/i)
  await page.locator(`[data-overlay-key="${CLERK_KEYS.unknown}"]`).click()
  await expect(page.locator('[data-evidence-status]')).toHaveAttribute('data-evidence-status', 'unknown')
  expect(await page.locator('[data-evidence-status]').innerText()).not.toMatch(/no-test/)
  await capture(page, 'clerk-evidence-unknown.png')
})

test('clerk field review, conflict, and blind audit at 1440', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  await expect(page.locator('[data-field-review="deliverySurface"] [data-review-outcome="accept"]')).toBeVisible()
  const review = page.waitForResponse((response) => (
    response.url().includes('/api/overlay/review') && response.request().method() === 'POST'
  ))
  await page.locator('[data-field-review="deliverySurface"] [data-review-outcome="accept"]').click()
  expect((await review).status()).toBe(200)
  await page.locator(`[data-overlay-key="${CLERK_KEYS.conflict}"]`).click()
  await expect(page.locator('[data-conflict]')).toBeVisible()
  await expect(page.locator('[data-conflict]')).toContainText('spec-gap')
  await expect(page.locator('[data-conflict]')).toContainText('missed-test')
  await expect(page.locator('[data-conflict]')).toContainText('evidenceChanged')
  await capture(page, 'clerk-conflict.png')
  await page.locator(`[data-overlay-key="${CLERK_KEYS.blind}"]`).click()
  await expect(page.locator('[data-blind-audit]')).toBeVisible()
  await expect(page.locator('[data-field="rcaClass"]')).toHaveCount(0)
  await expect(page.locator('[data-confidence]')).toHaveCount(0)
  await page.locator('[data-field="blindJudgment"]').fill('environment-bound')
  const judgment = page.waitForResponse((response) => (
    response.url().includes('/api/overlay/review') && response.request().method() === 'POST'
  ))
  await page.locator('[data-blind-submit]').click()
  expect((await judgment).status()).toBe(200)
  await expect(page.locator('[data-field="rcaClass"]')).toBeVisible()
  await expect(page.locator('[data-field="rcaClass"]')).toHaveValue('missed-test')
  await capture(page, 'clerk-blind-revealed.png')
})

test('manager quantitative panels at 1440', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  await expect(page.locator('[data-health]')).toBeVisible()
  await expect(page.locator('[data-calendar-policy]')).toContainText(/policy change/)
  await openReleasedChanges(page)
  await expect(page.locator('[data-metrics] table')).toBeVisible()
  const withheld = page.locator('[data-metrics] tr', {
    has: page.locator('[data-metric-id="observed-escape-share"]'),
  })
  await expect(withheld.locator('[data-metric-value]')).toBeVisible()
  await expect(withheld.locator('[data-metric-value]')).not.toHaveText('0')
  await openCustomerOrigins(page)
  await expect(page.locator('[data-findings]')).toContainText('association')
  await expect(page.locator('[data-prevention] [data-unmet]').first()).toBeVisible()
  await expect(page.locator('[data-prevention] [data-clearance]').first())
    .toContainText('Automatic release clearance: no')
  await page.getByRole('tab', { name: 'Statistics' }).click()
  const projection = await page.evaluate(async () => (await fetch('/api/manager')).json())
  const generatedMax = Math.max(
    ...projection.releases.calendar.buckets.map((bucket) => bucket.generated ?? 0),
  )
  const fixedMax = Math.max(
    ...projection.releases.calendar.buckets.map((bucket) => bucket.volume ?? 0),
  )
  await expect(page.locator('[data-trend-axis="count"]')).toHaveAttribute(
    'data-axis-max',
    String(niceMax(Math.max(generatedMax, fixedMax))),
  )
  await capture(page, 'manager-desktop-quantitative.png')
  await openCustomerOrigins(page)
  await expect(page.locator('[data-prevention]')).toBeVisible()
  await capture(page, 'manager-prevention.png')
  await openReleasedChanges(page)
  await page.locator('button[data-metric-id="test-customer-defect-ratio"]').click()
  await expect(page.locator('[data-numerator]')).toBeVisible()
  await expect(page.locator('[data-denominator]')).toBeVisible()
  await expect(page.locator('[data-numerator]')).toContainText('chg-1')
  await expect(page.locator('[data-denominator]')).toContainText('fam-c1')
  await capture(page, 'manager-denominator-drawer.png', { fullPage: false })
})

test('manager quantitative panels at 390', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await openView(page, harness.url)
  await expect(page.locator('[data-health]')).toBeVisible()
  await expect(page.locator('[data-calendar-policy]')).toContainText(/policy change/)
  await openReleasedChanges(page)
  await expect(page.locator('[data-metrics] table')).toBeVisible()
  await openCustomerOrigins(page)
  await expect(page.locator('[data-findings]')).toBeVisible()
  await expect(page.locator('[data-prevention]')).toBeVisible()
  await assertNoClip(page)
  await capture(page, 'manager-mobile-quantitative.png')
  await openReleasedChanges(page)
  await page.locator('button[data-metric-id="test-customer-defect-ratio"]').click()
  await expect(page.locator('[data-members]')).toBeVisible()
  await assertNoClip(page)
  if (await page.locator('[data-issue-key]').count() > 0) await assertKeysUnclipped(page)
})

test('manager and metrics APIs pin the same snapshotId', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openView(page, harness.url)
  const [manager, metrics] = await page.evaluate(async () => {
    const [managerBody, metricsBody] = await Promise.all([
      (await fetch('/api/manager')).json(),
      (await fetch('/api/metrics')).json(),
    ])
    return [managerBody, metricsBody]
  })
  expect(manager.snapshotId).toBe('snap-fixture')
  expect(metrics.snapshotId).toBe(manager.snapshotId)
})

test('clerk evidence packet shows failed gate identities and next action', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, clerkHarness.url)
  await page.locator(`[data-overlay-key="${CLERK_KEYS.exactTest}"]`).click()
  await expect(page.locator('[data-failed-gate]')).toBeVisible()
  await expect(page.locator('[data-failed-gate]')).toHaveAttribute('data-failed-gate', 'plan-identity')
  await expect(page.locator('[data-source-version]')).toHaveAttribute('data-source-version', 'plan-v3')
  await expect(page.locator('[data-tested-identity]')).toHaveAttribute('data-tested-identity', 'tested-lib-a')
  await expect(page.locator('[data-delivered-identity]')).toHaveAttribute(
    'data-delivered-identity',
    'delivered-lib-a',
  )
  await expect(page.locator('[data-next-action]')).toBeVisible()
  await expect(page.locator('[data-next-action]')).toHaveAttribute('data-next-action', 'rerun-exact-test')
  await expect(page.locator('[data-testing-gap]')).toContainText(/exact test not run/i)
  await capture(page, 'clerk-next-action.png')
})

test('clerk paused refresh banner at 1440', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await openClerk(page, pausedClerkHarness.url)
  await expect(page.locator('[data-refresh-status="awaiting_assessment"]')).toBeVisible()
  await expect(page.locator('[data-refresh-status]')).toContainText(/paused refresh/i)
  await capture(page, 'clerk-paused-refresh.png')
})

test('clerk s4 panels at 390', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  await openClerk(page, clerkHarness.url)
  await page.locator(`[data-overlay-key="${CLERK_KEYS.exactTest}"]`).click()
  await expect(page.locator('[data-testing-gap]')).toBeVisible()
  await capture(page, 'clerk-evidence-mobile.png')
  await page.locator(`[data-overlay-key="${CLERK_KEYS.conflict}"]`).click()
  await expect(page.locator('[data-conflict]')).toBeVisible()
  await capture(page, 'clerk-conflict-mobile.png')
  await page.locator(`[data-overlay-key="${CLERK_KEYS.blind}"]`).click()
  await expect(page.locator('[data-blind-audit]')).toBeVisible()
  await capture(page, 'clerk-blind-mobile.png')
  await openClerk(page, pausedClerkHarness.url)
  await expect(page.locator('[data-refresh-status]')).toBeVisible()
  await capture(page, 'clerk-paused-refresh-mobile.png')
})
