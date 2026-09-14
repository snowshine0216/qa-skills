import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../..')
const REFERENCE = resolve(ROOT, 'docs/design/customer-defect-trends/recovery-reference/index.html')
const REFERENCE_APP = resolve(ROOT, 'docs/design/customer-defect-trends/recovery-reference/app.mjs')
const NODE_LABELS = [
  'Customer issue', 'Introducing change', 'Affected artifact',
  'Applicable tests', 'Investigation', 'Learning action',
]
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

export const jsonGet = (page, path) => page.evaluate(async href => {
  const response = await fetch(href)
  if (!response.ok) throw new Error(`GET ${href} failed: ${response.status}`)
  return response.json()
}, path)

const hashUrl = async (request, href, base) => {
  const response = await request.get(href)
  expect(response.ok()).toBe(true)
  return { path: new URL(href, base).pathname, sha256: sha256(await response.body()) }
}

export async function captureServedAssets(page, url) {
  const resources = await page.evaluate(() => performance.getEntriesByType('resource').map(row => row.name))
  const origin = new URL(url).origin
  const local = resources.filter(href => new URL(href).origin === origin)
  const sources = [...new Set(local.filter(href => /\.m?js(?:$|\?)/.test(href)))]
  const styles = [...new Set(local.filter(href => /\.css(?:$|\?)/.test(href)))]
  return {
    index: await hashUrl(page.request, url, url),
    scripts: await Promise.all(sources.map(href => hashUrl(page.request, href, url))),
    styles: await Promise.all(styles.map(href => hashUrl(page.request, href, url))),
  }
}

export async function frozenFutureLayout() {
  const [html, app] = await Promise.all([readFile(REFERENCE), readFile(REFERENCE_APP)])
  const labels = [...app.toString('utf8').matchAll(/^\s*'([^']+)'/gm)]
    .map(match => match[1]).slice(0, 6)
  expect(labels).toEqual(NODE_LABELS)
  return {
    source: 'frozen-reference', paths: [
      'docs/design/customer-defect-trends/recovery-reference/index.html',
      'docs/design/customer-defect-trends/recovery-reference/app.mjs',
    ], sha256: sha256(Buffer.concat([html, app])), nodeLabels: labels, currentProductionC: false,
  }
}

export async function captureLayout(page, testInfo) {
  const measured = await page.evaluate(() => {
    const matrix = document.querySelector('[data-origin-matrix-scroll]')
    const overflowX = matrix ? getComputedStyle(matrix).overflowX : ''
    return {
      documentOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      bodyOverflow: document.body.scrollWidth > innerWidth + 1,
      matrixLocalScroll: Boolean(matrix && ['auto', 'scroll'].includes(overflowX)),
      matrix: matrix ? { overflowX, scrollWidth: matrix.scrollWidth, clientWidth: matrix.clientWidth } : null,
    }
  })
  expect(measured.documentOverflow).toBe(false)
  expect(measured.bodyOverflow).toBe(false)
  expect(measured.matrixLocalScroll).toBe(true)
  return { ...measured, viewport: testInfo.project.use.viewport }
}

const drawerIds = page => page.locator('[data-drawer][data-open="true"] [data-bucket-row] a').allTextContents()

export async function captureStatisticsJourney(page) {
  await expect(page.getByRole('tab', { name: 'Statistics' })).toHaveAttribute('aria-current', 'page')
  await page.locator('[data-split-choice="regression"]').click()
  await expect(page.locator('[data-split-choice="regression"]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-rca] button[data-kind="rca"][data-side="all"]').first().click()
  await expect(page.locator('[data-drawer][data-open="true"]')).toBeVisible()
  const before = { population: await page.locator('[data-stat="population"]').innerText(), drawerMemberIds: await drawerIds(page) }
  await page.getByRole('tab', { name: 'Customer origins' }).focus(); await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: 'Customer origins' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await page.getByRole('tab', { name: 'Investigation' }).click()
  await page.getByRole('tab', { name: 'Statistics' }).click()
  await page.goBack(); await expect(page.getByRole('tab', { name: 'Investigation' })).toHaveAttribute('aria-current', 'page')
  await page.goForward(); await expect(page.getByRole('tab', { name: 'Statistics' })).toHaveAttribute('aria-current', 'page')
  const after = { population: await page.locator('[data-stat="population"]').innerText(), drawerMemberIds: await drawerIds(page) }
  expect(after).toEqual(before)
  return {
    statistics: { selectedSplit: 'regression', before, after, retained: true },
    navigation: { visited: ['statistics', 'origins', 'changes', 'investigation'], keyboardActivated: true, backForwardRoundTrip: true },
  }
}

const selectFeatureInventory = async (page, release) => {
  await page.locator(`[data-feature-release="${release}"]`).click()
  await expect(page.locator(`[data-feature-release="${release}"]`)).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await expect(page.locator('[data-feature-details]')).toHaveAttribute('data-selected-release', release)
  const manager = await jsonGet(page, `/api/manager?release=${release}`)
  const uiCount = Number(await page.locator('[data-feature-count]').innerText())
  expect(uiCount).toBe(manager.features.featureCount)
  const result = { release, featureCount: uiCount, bundleVersion: manager.features.bundleVersion ?? manager.bundleVersion }
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  return { result, manager }
}

const readBucket = async (page, origins, bucket) => {
  await page.locator(`[data-origin-bucket="${bucket}"]`).click()
  await expect(page.locator('[data-origin-drawer][data-open="true"]')).toBeVisible()
  const api = await jsonGet(page, `/api/origins/members?${new URLSearchParams({
    reportBuild: '25.12', bucket, context: JSON.stringify(origins.context),
  })}`)
  const uiMemberIds = await page.locator('[data-origin-member-key]').allTextContents()
  expect([...uiMemberIds].sort()).toEqual([...(api.memberIds ?? [])].sort())
  return { bucket, api, uiMemberIds }
}

const closeDrawer = async (page, bucket) => {
  await page.evaluate(() => window.scrollTo(0, 0))
  const drawer = page.locator('[data-origin-drawer][data-open="true"]')
  const close = page.locator('[data-origin-drawer-close]')
  await expect(close).toBeFocused(); await expect(close).toBeInViewport()
  const box = await close.boundingBox()
  const nav = await page.locator('[data-destinations]').boundingBox()
  const drawerBox = await drawer.boundingBox()
  const drawerScroll = await drawer.evaluate(element => ({
    overflowY: getComputedStyle(element).overflowY,
    scrollHeight: element.scrollHeight, clientHeight: element.clientHeight,
  }))
  const viewportHeight = await page.evaluate(() => innerHeight)
  expect(box?.y).toBeGreaterThanOrEqual(0)
  expect(box?.y).toBeGreaterThanOrEqual((nav?.y ?? 0) + (nav?.height ?? 0))
  expect((box?.y ?? Infinity) + (box?.height ?? Infinity)).toBeLessThanOrEqual(viewportHeight)
  expect((drawerBox?.y ?? -1) + (drawerBox?.height ?? Infinity)).toBeLessThanOrEqual(viewportHeight)
  expect(['auto', 'scroll']).toContain(drawerScroll.overflowY)
  const unobscured = await close.evaluate(element => {
    const box = element.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return hit === element || element.contains(hit)
  })
  expect(unobscured).toBe(true)
  await close.click()
  await expect(page.locator('[data-origin-drawer][data-open="true"]')).toHaveCount(0)
  await expect(page.locator(`[data-origin-bucket="${bucket}"]`)).toBeFocused()
  return {
    closeButtonBox: box, navigationBox: nav, drawerBox, drawerScroll,
    viewportContained: true, localScroll: true, closeUnobscured: unobscured,
    closeClicked: true, focusReturnedTo: bucket,
  }
}

export async function captureOriginJourney(page, testInfo) {
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await page.locator('[data-report-build-choice="25.12"]').click()
  await expect(page.locator('[data-report-build-choice="25.12"]')).toHaveAttribute('aria-pressed', 'true')
  const origins = await jsonGet(page, '/api/origins?reportBuild=25.12')
  const population = Number(await page.locator('[data-origin-population]').innerText())
  expect(population).toBe(origins.counts.population)
  const f11 = await selectFeatureInventory(page, '25.11'); const after11 = Number(await page.locator('[data-origin-population]').innerText())
  const f12 = await selectFeatureInventory(page, '25.12'); const after12 = Number(await page.locator('[data-origin-population]').innerText())
  expect([after11, after12]).toEqual([population, population])
  const scopesPath = testInfo.outputPath('origin-scopes.png')
  await page.screenshot({ path: scopesPath, fullPage: true })
  await testInfo.attach('origin-scopes', { path: scopesPath, contentType: 'image/png' })
  const earlier = await readBucket(page, origins, 'earlier-release')
  expect(earlier.uiMemberIds.length).toBeGreaterThan(0)
  await closeDrawer(page, 'earlier-release')
  const unknown = await readBucket(page, origins, 'unknown')
  await page.evaluate(() => window.scrollTo(0, 0))
  const visualPath = testInfo.outputPath('unknown-drawer.png')
  await page.screenshot({ path: visualPath })
  await testInfo.attach('unknown-drawer', { path: visualPath, contentType: 'image/png' })
  const drawer = await closeDrawer(page, 'unknown')
  const cell = origins.matrix.cells.find(row => row.reportBuild === '25.12' && row.memberIds?.length > 0)
  expect(cell).toBeTruthy()
  await page.locator(`[data-origin-cell][data-source-release="${cell.sourceRelease ?? 'unknown'}"][data-report-build="25.12"]`).click()
  const matrixApi = await jsonGet(page, `/api/origins/members?${new URLSearchParams({ reportBuild: '25.12', sourceRelease: cell.sourceRelease ?? 'unknown', context: JSON.stringify(origins.context) })}`)
  const matrixUi = await page.locator('[data-origin-member-key]').allTextContents()
  expect([...matrixUi].sort()).toEqual([...(matrixApi.memberIds ?? [])].sort())
  const layout = await captureLayout(page, testInfo)
  await page.locator('[data-origin-member-key]').first().click()
  const selectedCaseKey = matrixUi[0]
  await expect(page.locator(`[data-pinned-case][data-case-key="${selectedCaseKey}"]`)).toBeVisible()
  await expect(page.locator('[data-origin-loading], [data-origin-stale], [data-origin-error]')).toHaveCount(0)
  await expect(page.locator('[data-dossier-not-collected]')).toBeVisible()
  await expect(page.locator('.chain-step')).toHaveCount(0)
  await page.evaluate(() => window.scrollTo(0, 0))
  return {
    origins, manager11: f11.manager, manager12: f12.manager,
    claim: { reportBuild: '25.12', reportBuildPopulation: population, context: origins.context, featureInventories: [f11.result, f12.result], reportBuildRetained: true, customerPopulationRetained: true },
    buckets: [earlier, unknown].map(row => ({ bucket: row.bucket, context: row.api.context, apiCount: row.api.count, apiMemberIds: row.api.memberIds ?? [], uiMemberIds: row.uiMemberIds })),
    matrix: { selected: true, reportBuild: '25.12', sourceRelease: cell.sourceRelease ?? 'unknown', context: matrixApi.context, apiCount: matrixApi.count, apiMemberIds: matrixApi.memberIds ?? [], uiMemberIds: matrixUi },
    dossier: { selectedCaseKey, opened: true, bannerVisible: true, chainStepCount: 0 },
    api: { earlier: earlier.api, unknown: unknown.api, matrix: matrixApi }, layout, drawer,
  }
}
