import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { createTriageServer } from '../../lib/http/server.mjs'
import { largeProjection, OWNER, projection } from '../snapshot/fixtures.mjs'

const evidence = '/Users/xuyin/Documents/Repository/qa-skills/output/playwright/cdt1054/1056'
let server, base, id, live

test.beforeAll(async () => {
  await mkdir(evidence, { recursive: true })
  live = largeProjection()
  server = createTriageServer({ readProjection: async () => live })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
  id = (await (await fetch(`${base}/api/triage?view=no-progress`)).json()).snapshot.id
  live = projection([])
})
test.afterAll(async () => new Promise((r) => server.close(r)))

const checkPagingAndSearch = async (page, group) => {
  const visited = []
  for (const current of [1, 2, 3, 4]) {
    visited.push(...await group.locator('[data-issue-key]').allTextContents())
    if (current < 4) {
      await group.getByRole('link', { name: 'Next page' }).first().click()
      await expect(group.getByText(`Page ${current + 1} of 4`, { exact: true }).first()).toBeVisible()
    }
  }
  expect(new Set(visited).size).toBe(76)
  await page.getByRole('searchbox', { name: 'Search issue key or summary' }).fill('Fixture')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(group.getByText('Showing 1–25 of 76 matching issues').first()).toBeVisible()
  await group.getByRole('link', { name: 'Next page' }).first().click()
  await expect(page).toHaveURL(/q=Fixture/)
  await expect(page).toHaveURL(/responsibleQe=/)
  await expect(page).toHaveURL(/page=2/)
  await expect(group.getByText('Page 2 of 4', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('searchbox', { name: 'Search issue key or summary' })).toHaveValue('Fixture')
  await page.getByRole('searchbox', { name: 'Search issue key or summary' }).fill('BCVE-076')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(group.locator('[data-issue-key]')).toHaveText(['BCVE-076'])
  await expect(page).toHaveURL(/snapshot=/)
  await expect(page).toHaveURL(/responsibleQe=/)
  await expect(group.getByRole('link', { name: 'BCVE-076', exact: true }))
    .toHaveAttribute('href', 'https://jira.example.test/browse/BCVE-076')
}

for (const width of [1440, 390]) test(`snapshot groups at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto(`${base}/?view=no-progress&snapshot=${id}`)
  await expect(page.getByRole('heading', { name: 'No progress ≥14 days', exact: true })).toBeVisible()
  await expect(page.getByText('78 issues', { exact: true })).toBeVisible()
  await expect(page.locator('.np-all [data-issue-key]')).toHaveCount(78)
  await expect(page.locator('.np-all [data-issue-key]').first()).toBeVisible()
  await expect(page.locator('.np-all [data-label="Responsible QE"]').first()).toContainText('Current assignee:')
  await page.screenshot({ path: `${evidence}/${width}-all-defects.png`, fullPage: true })
  const group = page.getByRole('region', { name: 'yaoli issues' })
  const viewGroup = group.getByRole('link', { name: "View yaoli's 76 issues", exact: true })
  await expect(viewGroup).toHaveAttribute('href', new RegExp(`responsibleQe=${encodeURIComponent(OWNER)}`))
  await viewGroup.click()
  await expect(page).toHaveURL(/responsibleQe=/)
  await expect(group.getByRole('button', { name: 'Collapse yaoli' })).toHaveAttribute('aria-expanded', 'true')
  await expect(group.getByText('Showing 1–25 of 76 matching issues').first()).toBeVisible()
  await page.screenshot({ path: `${evidence}/${width}-expanded.png`, fullPage: true })
  await group.getByRole('button', { name: 'Collapse yaoli' }).press('Enter')
  await expect(group.getByRole('button', { name: 'Expand yaoli' })).toBeVisible()
  await expect(group.getByRole('button', { name: 'Expand yaoli' })).toBeFocused()
  await group.getByRole('button', { name: 'Expand yaoli' }).press('Enter')
  await expect(group.locator('[data-issue-key]')).toHaveCount(25)
  await expect(page.locator('.np-all')).toHaveCount(0)
  await expect(page.locator('[data-issue-key]')).toHaveCount(25)
  await checkPagingAndSearch(page, group)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const results = await new AxeBuilder({ page }).analyze()
  await writeFile(`${evidence}/${width}-accessibility.json`, JSON.stringify(results, null, 2))
  expect(results.violations).toEqual([])
  await page.screenshot({ path: `${evidence}/${width}-search.png`, fullPage: true })
  await page.reload()
  await expect(group.locator('[data-issue-key]')).toHaveText(['BCVE-076'])
  await page.getByRole('link', { name: 'All matching defects', exact: true }).click()
  await expect(page.locator('.np-all [data-issue-key]')).toHaveText(['BCVE-076'])
  expect(new URL(page.url()).searchParams.has('responsibleQe')).toBe(false)
  expect(new URL(page.url()).searchParams.get('q')).toBe('BCVE-076')
  await page.goto(`${base}/?view=no-progress&snapshot=${'f'.repeat(64)}`)
  await expect(page.getByRole('heading', { name: 'Snapshot unavailable' })).toBeVisible()
  await page.screenshot({ path: `${evidence}/${width}-unavailable.png`, fullPage: true })
})
