import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
import { publishInvestigationRevision } from './fixtures/investigation.mjs'
import { startPersistedServer } from './persisted-server.mjs'

const expect = baseExpect.configure({ timeout: 8_000 })
const NODE_IDS = ['customer', 'change', 'artifact', 'tests', 'investigation', 'action']
const PILOTS = ['BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942']
const shots = process.env.CDT_RECOVERY_BROWSER_OUTPUT
  ?? join(tmpdir(), 'cdt-investigation-shots')

let harness
let outputRoot

const nodeIds = (page) => page.locator('[data-pinned-case] [data-node-id]').evaluateAll(
  (nodes) => nodes.map((node) => node.getAttribute('data-node-id')),
)

const selectCase = async (page, key) => {
  await page.locator(`[data-queue-row][data-case-key="${key}"]`).click()
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', key)
}

const expectCaseReadFailureVisible = (page) => expect(
  page.locator('[data-case-unavailable], [data-case-stale-identity]').first(),
).toBeVisible()

const openInvestigation = async (page, query = 'view=investigation&reportBuild=25.12') => {
  await page.goto(`${harness.url}/?${query}`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-investigation]')).toBeVisible()
  await expect(page.locator('[data-case-queue]')).toBeVisible()
}

test.beforeAll(async () => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-investigation-'))
  harness = await startPersistedServer({ outputRoot, seedInvestigation: true })
  await mkdir(shots, { recursive: true })
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('six nodes are present and ordered for every ticket', async ({ page }, info) => {
  test.setTimeout(120_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCIN-6936')
  await expect(page.locator('[data-stat="population"]')).toHaveCount(0)
  await expect(page.locator('[data-health]')).toHaveCount(0)
  await expect(page.locator('[data-split]')).toHaveCount(0)
  for (const key of PILOTS) {
    await selectCase(page, key)
    expect(await nodeIds(page)).toEqual(NODE_IDS)
    const order = await page.evaluate(() => {
      const investigation = document.querySelector('[data-investigation]')
      const marks = ['[data-case-queue]', '[data-pinned-case]', '[data-supporting-evidence]', '[data-proposed-action]']
      return marks.map((selector) => investigation.querySelector(selector)
        && investigation.innerHTML.indexOf(investigation.querySelector(selector).outerHTML.slice(0, 40)))
    })
    expect(order[0]).toBeGreaterThan(-1)
    expect(order[1]).toBeGreaterThan(order[0])
    expect(order[2]).toBeGreaterThan(order[1])
    expect(order[3]).toBeGreaterThan(order[2])
    await expect(page.locator('[data-pinned-case]')).toContainText(key)
  }
  await page.screenshot({
    path: join(shots, `six-nodes-${info.project.name}.png`), fullPage: true,
  })
})

test('customer key opens a dossier without familyId', async ({ page }) => {
  test.setTimeout(90_000)
  const family = []
  page.on('request', (request) => {
    if (request.url().includes('/api/investigation/')) family.push(request.url())
  })
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCDA-9507')
  await expect(page.locator('[data-pinned-case]')).toContainText('BCDA-9507')
  await expect(page.locator('[data-pinned-case]')).not.toContainText('familyId')
  expect(await nodeIds(page)).toEqual(NODE_IDS)
  expect(family).toEqual([])
})

test('source ticket kind is retained', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCDA-9507')
  await expect(page.locator('[data-source-kind]')).toHaveAttribute('data-source-kind', 'defect')
  await expect(page.locator('[data-pinned-case]')).toContainText('DE332316')
  await expect(page.locator('[data-pinned-case]')).toContainText('25.08')
  await selectCase(page, 'BCFR-4871')
  await expect(page.locator('[data-source-kind]')).toHaveAttribute('data-source-kind', 'unknown')
  await expect(page.locator('[data-pinned-case]')).toContainText('reviewed unknown')
  await selectCase(page, 'BCED-4942')
  await expect(page.locator('[data-source-kind]')).toHaveAttribute('data-source-kind', 'other')
  await expect(page.locator('[data-pinned-case]')).toContainText('NDE-iframe')
  await expect(page.locator('[data-pinned-case]')).toContainText('26.02')
})

test('fix record is not automatically introducing code', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCDA-9507')
  const change = page.locator('[data-node-id="change"]')
  await expect(change).toHaveAttribute('data-node-reason', 'fix-record-is-not-introducing-change')
  await expect(change).toContainText('not automatically introducing')
  await expect(change).toContainText('fixing')
  await expect(change).not.toContainText('introducing-change')
})

test('same source capture supports separate complaint judgments', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCIN-6936')
  await expect(page.locator('[data-pinned-case]')).toContainText('Library filter X')
  await expect(page.locator('[data-pinned-case]')).not.toContainText('Web filter Y')
  await selectCase(page, 'BCIN-6968')
  await expect(page.locator('[data-pinned-case]')).toContainText('Web filter Y')
  await expect(page.locator('[data-pinned-case]')).not.toContainText('Library filter X')
})

test('PR link alone leaves artifact applicability unresolved', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCDA-9507')
  await expect(page.locator('[data-node-id="change"] a')).toHaveAttribute(
    'href', 'https://github.com/mstr-kiai/web-dossier/pull/20507',
  )
  await expect(page.locator('[data-node-id="artifact"]')).toContainText('pr-link-is-not-affected-artifact')
  await expect(page.locator('[data-node-id="tests"]')).toContainText('artifact-applicability-unresolved')
  await expect(page.locator('[data-node-id="tests"]')).not.toContainText('untested')
})

test('unknown after bounded search differs from never searched', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCFR-4871')
  await expect(page.locator('[data-node-id="change"]')).toContainText('bounded-search-incomplete')
  await expect(page.locator('[data-node-id="tests"]')).toContainText('not-attempted')
  await expect(page.locator('[data-proposed-action]')).toContainText('not-attempted')
  await expect(page.locator('[data-proposed-action]')).not.toContainText(
    'PROPOSED: browser compatibility + pre/post reproduction',
  )
})

test('node detail and browser back retain case selection and queue position', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCIN-6936')
  await page.locator('[data-case-queue]').evaluate((node) => { node.scrollLeft = 180 })
  await page.locator('[data-node-id="change"] [data-node-open]').click()
  await expect(page.locator('[data-investigation-detail]')).toBeVisible()
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', 'BCIN-6936')
  await page.goBack()
  await expect(page.locator('[data-investigation-detail]')).toHaveCount(0)
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', 'BCIN-6936')
  await expect(page).toHaveURL(/case=BCIN-6936/)
})

test('case versions are pinned across publication', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCIN-6936')
  await expect(page.locator('[data-pinned-case]')).toContainText('Library filter X')
  const published = harness.investigation.published.find((row) => row.caseKey === 'BCIN-6936')
  await publishInvestigationRevision({
    outputRoot: harness.outputRoot, packet: published.packet, summary: 'revision beta must not paint',
  })
  await page.locator('[data-node-id="customer"] [data-node-open]').click()
  await expect(page.locator('[data-investigation-detail]')).toBeVisible()
  await expect(page.locator('[data-pinned-case]')).toContainText('Library filter X')
  await expect(page.locator('[data-pinned-case]')).not.toContainText('revision beta')
  await page.locator('[data-node-close]').click()
  await page.locator('[data-queue-row][data-case-key="BCIN-6936"]').click()
  await expect(page.locator('[data-pinned-case]')).toContainText('Library filter X')
})

test('current case read failure retains explicit stale identity', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCIN-6936')
  await expect(page.locator('[data-pinned-case]')).toContainText('BCIN-6936')
  await page.route('**/api/cases/BCIN-6936**', (route) => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'case_materialization_corrupt' }),
  }))
  await page.locator('[data-queue-row][data-case-key="BCIN-6936"]').click()
  await expectCaseReadFailureVisible(page)
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', 'BCIN-6936')
  await expect(page.locator('[data-pinned-case]')).toContainText('BCIN-6936')
})

test('superseded case response cannot overwrite selected ticket', async ({ page }) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCIN-6936')
  await selectCase(page, 'BCDA-9507')
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', 'BCDA-9507')
  await expect(page.locator('[data-pinned-case]')).toContainText('iframe never paints')
  await expect(page.locator('[data-pinned-case]')).not.toContainText('Library filter X')
})

test('direct investigation reload resolves queue and selected case without origin filters', async ({ page }) => {
  test.setTimeout(90_000)
  const originFilters = []
  page.on('request', (request) => {
    if (request.url().includes('/api/cases') && /bucket=|sourceRelease=/.test(request.url())) {
      originFilters.push(request.url())
    }
  })
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCIN-6936')
  await expect(page).not.toHaveURL(/origin=|sourceRelease=/)
  await expect(page.locator('[data-queue-row][data-case-key="BCIN-6936"]')).toBeVisible()
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', 'BCIN-6936')
  expect(originFilters).toEqual([])
})

test('investigation mobile preserves queue dossier support action order without page overflow', async ({ page }, info) => {
  test.setTimeout(90_000)
  await openInvestigation(page, 'view=investigation&reportBuild=25.12&case=BCIN-6936')
  const metrics = await page.evaluate(() => {
    const root = document.querySelector('[data-investigation]')
    const queue = root.querySelector('[data-case-queue]')
    const dossier = root.querySelector('[data-pinned-case]')
    const support = root.querySelector('[data-supporting-evidence]')
    const action = root.querySelector('[data-proposed-action]')
    const html = root.innerHTML
    return {
      order: [html.indexOf('data-case-queue'), html.indexOf('data-pinned-case'),
        html.indexOf('data-supporting-evidence'), html.indexOf('data-proposed-action')],
      overflow: {
        doc: document.documentElement.scrollWidth <= innerWidth + 1,
        body: document.body.scrollWidth <= innerWidth + 1,
        queueLocal: queue.scrollWidth >= queue.clientWidth - 1,
      },
      present: Boolean(queue && dossier && support && action),
    }
  })
  expect(metrics.present).toBe(true)
  expect(metrics.order[0]).toBeGreaterThan(-1)
  expect(metrics.order[1]).toBeGreaterThan(metrics.order[0])
  expect(metrics.order[2]).toBeGreaterThan(metrics.order[1])
  expect(metrics.order[3]).toBeGreaterThan(metrics.order[2])
  expect(metrics.overflow.doc).toBe(true)
  expect(metrics.overflow.body).toBe(true)
  await page.screenshot({
    path: join(shots, `mobile-order-${info.project.name}.png`), fullPage: true,
  })
})
