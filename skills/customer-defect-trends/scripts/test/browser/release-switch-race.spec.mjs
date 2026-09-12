import { expect, test } from '@playwright/test'
import { startFixtureServer } from './fixture-server.mjs'
import { openView } from './journeys.mjs'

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
  await page.locator('[data-feature-release="25.11"]').click()
  await expect(page.locator('[data-feature-details]')).toContainText('FEATURE-25.11')
  await page.locator('button[data-metric-id]').first().click()

  await expect(page.locator('[data-members]')).toBeVisible()
  expect(requests).toEqual([{ release: '25.11', bundleVersion: 'bundle-before-pointer-move' }])
})
