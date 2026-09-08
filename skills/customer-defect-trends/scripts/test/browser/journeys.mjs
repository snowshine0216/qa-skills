import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'

const jsonOut = process.env.PLAYWRIGHT_JSON_OUTPUT_FILE
export const CAPTURE_DIR = jsonOut
  ? dirname(resolve(jsonOut))
  : resolve('output/playwright/customer-defect-trends/enhancements/s8')
export const scans = []

export const capturePath = (name) => resolve(CAPTURE_DIR, name)

export const prepareCaptureDir = () => mkdir(CAPTURE_DIR, { recursive: true })

export const openView = async (page, url, path = '/') => {
  await page.goto(new URL(path, url).href, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
}

export const openClerk = async (page, url) => {
  await page.goto(new URL('/overlay', url).href, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="overlay"]')).toBeVisible()
  await expect(page.locator('[data-overlay-key]').first()).toBeVisible()
  await expect(page.locator('[data-source-pane]')).toBeVisible()
}

export const capture = async (page, name, { fullPage = true } = {}) => {
  await page.screenshot({ path: capturePath(name), fullPage })
}

export const scanAxe = async (page, journey) => {
  const results = await new AxeBuilder({ page }).analyze()
  scans.push({
    journey,
    scanId: `${journey}-axe`,
    violations: results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact ?? null,
      nodes: violation.nodes.length,
    })),
  })
  const serious = results.violations.filter((item) => item.impact === 'serious' || item.impact === 'critical')
  expect(serious, serious.map((item) => item.id).join(', ')).toEqual([])
}

export const assertNoClip = async (page) => {
  const metrics = await page.evaluate(() => ({
    doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    body: [document.body.scrollWidth, document.body.clientWidth],
  }))
  expect(metrics.doc[0]).toBeLessThanOrEqual(metrics.doc[1] + 1)
  expect(metrics.body[0]).toBeLessThanOrEqual(metrics.body[1] + 1)
}

export const assertKeysUnclipped = async (page) => {
  const clipped = await page.locator('[data-issue-key]').evaluateAll((nodes) =>
    nodes
      .filter((node) => node.scrollWidth > node.clientWidth + 1)
      .map((node) => node.textContent),
  )
  expect(clipped).toEqual([])
}

export const rateOf = async (page, stat) =>
  Number(await page.locator(`[data-stat="${stat}"]`).getAttribute('data-rate'))

export const bucketReleases = (page) =>
  page.locator('[data-bucket-list] [data-bucket-row]').evaluateAll((rows) =>
    rows.map((row) => row.getAttribute('data-release')),
  )

export const bucketStatuses = (page) =>
  page.locator('[data-bucket-list] [data-bucket-row]').evaluateAll((rows) =>
    rows.map((row) => row.getAttribute('data-status')),
  )

export const assertNoCustomerNamesInKeys = async (page) => {
  const list = page.locator('[data-bucket-list]')
  await expect(list).toBeVisible()
  expect(await list.innerText()).not.toMatch(/Acme Fixture Co|Beta Fixture/)
  const headers = await list.locator('thead th').allTextContents()
  expect(headers.join(' ')).not.toMatch(/customer/i)
}
