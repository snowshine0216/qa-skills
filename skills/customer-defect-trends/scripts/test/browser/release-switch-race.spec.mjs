import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { startFixtureServer } from './fixture-server.mjs'
import { openView } from './journeys.mjs'
import { startPersistedServer } from './recovery/persisted-server.mjs'

let harness

test.beforeAll(async () => {
  harness = await startFixtureServer()
})

test.afterAll(async () => {
  await harness?.close()
})

const releaseProjection = (base, release) => ({
  ...base,
  featureRelease: release,
  features: {
    ...base.features,
    release,
    releases: ['25.12', '25.11', '25.08'],
    rows: [{ key: `FEATURE-${release}`, summary: `Feature ${release}`, release, outcome: 'unresolved' }],
  },
})

test('keeps the newest release when older manager responses finish out of order', async ({ page }) => {
  const base = await (await fetch(`${harness.url}/api/manager`)).json()
  const initial = releaseProjection(base, '25.12')
  const requests = new Map()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('**/api/manager*', async (route) => {
    const release = new URL(route.request().url()).searchParams.get('release')
    if (!release) return route.fulfill({ json: initial })
    requests.set(release, route)
  })

  await openView(page, harness.url)
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await page.locator('[data-feature-release="25.11"]').click()
  await page.locator('[data-feature-release="25.08"]').click()
  await expect.poll(() => requests.size).toBe(2)
  await requests.get('25.08').fulfill({ json: releaseProjection(base, '25.08') })
  await expect(page.locator('[data-feature-details]')).toContainText('FEATURE-25.08')
  await requests.get('25.11').fulfill({ json: releaseProjection(base, '25.11') })
  await page.waitForTimeout(50)

  await expect(page.locator('[data-feature-details]')).toContainText('FEATURE-25.08')
  await expect(page.locator('[data-feature-release="25.08"]')).toHaveAttribute('aria-pressed', 'true')
  expect(pageErrors).toEqual([])
})

test('ignores a superseded failure and reports the current release failure', async ({ page }) => {
  const base = await (await fetch(`${harness.url}/api/manager`)).json()
  const initial = releaseProjection(base, '25.12')
  const requests = new Map()
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.route('**/api/manager*', async (route) => {
    const release = new URL(route.request().url()).searchParams.get('release')
    if (!release) return route.fulfill({ json: initial })
    requests.set(release, route)
  })

  await openView(page, harness.url)
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await page.locator('[data-feature-release="25.11"]').click()
  await page.locator('[data-feature-release="25.08"]').click()
  await expect.poll(() => requests.size).toBe(2)
  await requests.get('25.11').fulfill({ status: 503, body: 'superseded unavailable' })
  await requests.get('25.08').fulfill({ status: 503, body: 'current unavailable' })

  await expect(page.locator('[data-release-load-error]')).toContainText('25.08')
  await expect(page.locator('[data-feature-release="25.12"]')).toHaveAttribute('aria-pressed', 'true')
  expect(pageErrors).toEqual([])
})

test('pins metric drilldowns to the bundle painted by the selected release', async ({ page }) => {
  const base = await (await fetch(`${harness.url}/api/manager`)).json()
  const initial = releaseProjection(base, '25.12')
  const selected = { ...releaseProjection(base, '25.11'), bundleVersion: 'bundle-before-pointer-move' }
  const requests = []
  await page.route('**/api/manager*', async (route) => {
    const release = new URL(route.request().url()).searchParams.get('release')
    await route.fulfill({ json: release ? selected : initial })
  })
  await page.route('**/api/metrics/*', async (route) => {
    const url = new URL(route.request().url())
    requests.push({ release: url.searchParams.get('release'), bundleVersion: url.searchParams.get('bundleVersion') })
    await route.fulfill({ json: { metricId: 'changes-with-observed-escapes', membership: {} } })
  })

  await openView(page, harness.url)
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await page.locator('[data-feature-release="25.11"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('FEATURE-25.11')
  await page.locator('button[data-metric-id]').first().click()

  await expect(page.locator('[data-members]')).toBeVisible()
  expect(requests).toEqual([{ release: '25.11', bundleVersion: 'bundle-before-pointer-move' }])
})

test.describe('independent origin generations', () => {
  let originHarness
  let originRoot

  test.beforeAll(async () => {
    originRoot = await mkdtemp(join(tmpdir(), 'cdt-s24-races-'))
    originHarness = await startPersistedServer({ outputRoot: originRoot, seedOrigins: true })
  })

  test.afterAll(async () => {
    await originHarness?.close()
    if (originRoot) await rm(originRoot, { recursive: true, force: true })
  })

  const openOriginView = async (page) => {
    await page.goto(originHarness.url, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('[data-page="manager"]')).toBeVisible()
    await page.getByRole('tab', { name: 'Customer origins' }).click()
    await expect(page.getByRole('tab', { name: 'Customer origins' })).toHaveAttribute('aria-current', 'page')
  }

  test('delayed origin members cannot overwrite the selected report build', async ({ page }) => {
    test.setTimeout(90_000)
    const requests = new Map()
    await page.route('**/api/origins/members*', async (route) => {
      const reportBuild = new URL(route.request().url()).searchParams.get('reportBuild') ?? ''
      requests.set(reportBuild, route)
    })
    await openOriginView(page)
    await page.locator('[data-report-build-choice="25.12"]').click()
    await expect(page.locator('[data-origin-population]')).toHaveText('67')
    await page.locator('[data-origin-bucket="earlier-release"]').click()
    await expect.poll(() => requests.has('25.12')).toBe(true)
    await page.locator('[data-report-build-choice="unknown"]').click()
    await expect.poll(() => requests.has('unknown')).toBe(true)
    await requests.get('25.12').continue()
    await page.waitForTimeout(50)
    await expect(page.locator('[data-origin-member-key="BCDA-9507"]')).toHaveCount(0)
    await requests.get('unknown').continue()
  })

  test('delayed case detail cannot overwrite the selected case', async ({ page }) => {
    test.setTimeout(90_000)
    const requests = new Map()
    await page.route('**/api/origins/members*', async (route) => {
      const key = new URL(route.request().url()).searchParams.get('key')
      if (!key) return route.continue()
      requests.set(key, route)
    })
    await openOriginView(page)
    await page.locator('[data-report-build-choice="25.12"]').click()
    await expect(page.locator('[data-origin-population]')).toHaveText('67')
    await page.locator('[data-origin-bucket="earlier-release"]').click()
    await expect(page.locator('[data-origin-member-key="BCDA-9507"]')).toBeVisible()
    await page.locator('[data-origin-member-key="BCDA-9507"]').click()
    await expect.poll(() => requests.has('BCDA-9507')).toBe(true)
    await page.locator('[data-back-to-origins]').click()
    await expect(page.locator('[data-origin-member-key="BCED-4705"]')).toBeVisible()
    await page.locator('[data-origin-member-key="BCED-4705"]').click()
    await expect.poll(() => requests.has('BCED-4705')).toBe(true)
    await requests.get('BCDA-9507').continue()
    await page.waitForTimeout(50)
    await expect(page.locator('[data-pinned-case]')).toContainText('BCED-4705')
    await expect(page.locator('[data-pinned-case]')).not.toContainText('BCDA-9507')
    await requests.get('BCED-4705').continue()
  })

  test('Feature switching preserves the active origin request', async ({ page }) => {
    test.setTimeout(90_000)
    const held = []
    await page.route('**/api/origins/members*', async (route) => {
      held.push(route)
    })
    await openOriginView(page)
    await page.locator('[data-report-build-choice="25.12"]').click()
    await expect(page.locator('[data-origin-population]')).toHaveText('67')
    await page.locator('[data-origin-bucket="earlier-release"]').click()
    await expect.poll(() => held.length).toBe(1)
    await page.locator('[data-feature-release="25.11"]').click()
    await expect(page.locator('[data-feature-release="25.11"]')).toHaveAttribute('aria-pressed', 'true')
    await held[0].continue()
    await expect(page.locator('[data-origin-member-key="BCDA-9507"]')).toBeVisible()
    await expect(page.locator('[data-origin-population]')).toHaveText('67')
  })
})
