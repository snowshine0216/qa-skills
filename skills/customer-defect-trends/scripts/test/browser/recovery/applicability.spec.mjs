import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'

const expect = baseExpect.configure({ timeout: 8_000 })
const NODE_IDS = ['customer', 'change', 'artifact', 'tests', 'investigation', 'action']
const shots = process.env.CDT_RECOVERY_BROWSER_OUTPUT
  ?? join(tmpdir(), 'cdt-applicability-shots')

let harness
let outputRoot

const openLanding = async (page) => {
  await page.goto(`${harness.url}/`, { waitUntil: 'domcontentloaded' })
}

const openInvestigation = async (page) => {
  await page.getByRole('tab', { name: 'Investigation' }).click()
  await expect(page.locator('[data-investigation]')).toBeVisible()
  await expect(page.locator('[data-case-queue]')).toBeVisible()
}

const selectCase = async (page, key) => {
  await page.locator(`[data-queue-row][data-case-key="${key}"]`).click()
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', key)
}

const hierarchy = async (page) => {
  const root = page.locator('[data-investigation]')
  if (await root.count() === 0) return [-1, -1, -1, -1]
  return root.evaluate((node) => {
    const marks = ['[data-case-queue]', '[data-pinned-case]', '[data-supporting-evidence]', '[data-proposed-action]']
    return marks.map((selector) => {
      const child = node.querySelector(selector)
      return child ? node.innerHTML.indexOf(child.outerHTML.slice(0, 40)) : -1
    })
  })
}

const noOverflow = async (page) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  expect(overflow).toBe(false)
}

test.beforeAll(async () => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-applicability-'))
  harness = await startPersistedServer({ outputRoot, seedInvestigation: true, seedApplicability: true })
  await mkdir(shots, { recursive: true })
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test('case tests and Released changes open the same pinned auditable matrix', async ({ page }, info) => {
  test.setTimeout(120_000)
  await openLanding(page)
  await openInvestigation(page)
  await selectCase(page, 'BCIN-6936')
  await page.locator('[data-node-open="tests"]').click()
  await expect(page.locator('[data-test-detail]')).toBeVisible()
  await expect(page.locator('[data-historical-assertion]')).toContainText('CHK-01')
  await expect(page.locator('[data-original-attempt]')).toBeVisible()
  const fromCase = await page.locator('[data-open-test-matrix]').first()
  await fromCase.click()
  await expect(page.locator('[data-test-matrix]')).toBeVisible()
  const caseCells = await page.locator('[data-matrix-cell]').evaluateAll(
    (nodes) => nodes.map((node) => node.getAttribute('data-cell-id')).filter(Boolean).sort(),
  )
  expect(caseCells.length).toBeGreaterThan(0)
  await page.locator('[data-matrix-close]').click()
  await expect(page.locator('[data-test-matrix]')).toHaveCount(0)
  await expect(page.locator('[data-case-queue]')).toBeVisible()
  expect(await page.locator('[data-pinned-case] [data-node-id]').evaluateAll(
    (nodes) => nodes.map((node) => node.getAttribute('data-node-id')),
  )).toEqual(NODE_IDS)
  const investigationOrder = await hierarchy(page)
  expect(investigationOrder[0]).toBeGreaterThan(-1)
  expect(investigationOrder[1]).toBeGreaterThan(investigationOrder[0])
  await page.getByRole('tab', { name: 'Released changes' }).click()
  const releaseChip = page.getByRole('button', { name: '25.11' })
  if (await releaseChip.count()) await releaseChip.click()
  await page.locator('[data-feature-details] [data-open-test-matrix]').click()
  await expect(page.locator('[data-test-matrix]')).toBeVisible()
  const changeCells = await page.locator('[data-matrix-cell]').evaluateAll(
    (nodes) => nodes.map((node) => node.getAttribute('data-cell-id')).filter(Boolean).sort(),
  )
  expect(changeCells).toEqual(caseCells)
  await noOverflow(page)
  await page.screenshot({ path: join(shots, `matrix-${info.project.name}.png`), fullPage: true })
})

test('later attempts stay visible without historical coverage', async ({ page }) => {
  test.setTimeout(120_000)
  await openLanding(page)
  await openInvestigation(page)
  await selectCase(page, 'BCIN-6936')
  await page.locator('[data-node-open="tests"]').click()
  await expect(page.locator('[data-later-evidence]')).toContainText('26.09')
  await expect(page.locator('[data-later-evidence]')).toContainText('a-later-26.09')
  await page.locator('[data-open-test-matrix]').first().click()
  await expect(page.locator('[data-test-matrix]')).toBeVisible()
  const historical = await page.locator('[data-matrix-cell]').evaluateAll((nodes) => nodes.map((node) => ({
    id: node.getAttribute('data-cell-id'),
    text: node.textContent,
  })))
  expect(historical.some((row) => /26\.09/.test(row.text ?? ''))).toBe(false)
  await expect(page.locator('[data-later-evidence]')).toBeVisible()
  expect(await hierarchy(page)).toEqual(expect.arrayContaining([expect.any(Number)]))
})

test('missing history shows bounded receipt and next source', async ({ page }) => {
  test.setTimeout(120_000)
  await openLanding(page)
  await openInvestigation(page)
  await selectCase(page, 'BCFR-4871')
  await page.locator('[data-node-open="tests"]').click()
  await expect(page.locator('[data-test-detail]')).toBeVisible()
  await expect(page.locator('[data-unavailable-reason]')).toBeVisible()
  await expect(page.locator('[data-next-lookup]')).toContainText(/retrieve|confluence|next/i)
  await expect(page.locator('[data-test-detail]')).not.toContainText(/not tested/i)
  const order = await hierarchy(page)
  expect(order[0]).toBeGreaterThan(-1)
  expect(order[1]).toBeGreaterThan(order[0])
  expect(order[2]).toBeGreaterThan(order[1])
  expect(order[3]).toBeGreaterThan(order[2])
  await noOverflow(page)
})
