import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mkdir, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { createTriageServer } from '../../lib/http/server.mjs'
import { largeProjection, OWNER, projection } from '../snapshot/fixtures.mjs'

let server, base, id, live, root

test.beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'qe-grouped-browser-'))
  const source = largeProjection()
  live = { ...source, rows: source.rows.map((row, index) => ({ ...row,
    labels: row.currentAssignee?.accountId === OWNER ? ['yatong_Q3', ...(index === 0 ? ['yaoli_q4'] : [])] : [],
  })) }
  server = createTriageServer({ readProjection: async () => live, outputDir: root })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
  id = (await (await fetch(`${base}/api/triage?view=no-progress`)).json()).snapshot.id
  live = projection([])
})
test.afterAll(async () => {
  if (server) await new Promise((r) => server.close(r))
  if (root) await rm(root, { recursive: true, force: true })
})

const checkQueriesAndCopy = async (page, group) => {
  const query = await page.locator('.root-export textarea').inputValue()
  expect(query).toContain('project = BI')
  expect(query).toContain('QAC')
  expect(query).not.toMatch(/key in|updated\s*<=/i)
  const open = page.locator('.root-actions a')
  expect(new URL(await open.getAttribute('href')).origin).toBe('https://jira.example.test')
  await group.getByRole('button', { name: 'Source filter', exact: true }).press('Enter')
  await expect(group.locator('textarea')).toBeVisible()
  await expect(group.locator('[data-row-key]:visible')).toHaveCount(76)
  expect(await group.locator('textarea').inputValue()).toContain('"yatong_q4"')
  await group.getByRole('button', { name: 'Source filter', exact: true }).press('Enter')
  await page.evaluate(() => {
    document.execCommand = () => true
    window.fixtureCopies = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => { throw Error('API must not be called') } } })
    document.execCommand = () => { window.fixtureCopies.push(document.querySelector('.np-copy-buffer').value); return true }
  })
  await page.locator('.root-actions [data-copy-jql]').click()
  await expect(page.locator('.root-export [data-copy-status]')).toHaveText('JQL copied.')
  expect(await page.evaluate(() => window.fixtureCopies[0])).toBe(query)
  await group.locator('[data-copy-jql]').click()
  await expect(group.locator('[data-copy-status]')).toHaveText('JQL copied.')
  expect(await page.evaluate(() => window.fixtureCopies[1])).toBe(await group.locator('textarea').inputValue())
  expect(new URL(await group.locator('.section-tools a').getAttribute('href')).searchParams.get('jql')).toContain('labels IN')
  return query
}

const checkSearch = async (page, query) => {
  const search = page.getByRole('searchbox', { name: 'Search issue key or summary' })
  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await page.keyboard.press('Control+k')
  await expect(search).toBeFocused()
  await search.fill('BCVE-001')
  await expect(search).toBeFocused()
  await search.press('ArrowLeft')
  expect(await search.evaluate(node => node.selectionStart)).toBe(7)
  await expect(page.locator('[data-search-status]')).toHaveText('Showing 2 QE memberships across 1 matching unique issues · JQL scope is unchanged')
  await expect(page.locator('[data-row-key]:visible')).toHaveCount(2)
  await expect(page).toHaveURL(/q=BCVE-001/)
  expect(await page.locator('.root-export textarea').inputValue()).toBe(query)
  await page.reload()
  await expect(search).toHaveValue('BCVE-001')
  await expect(page.locator('[data-row-key]:visible')).toHaveCount(2)
  await search.fill('no-such-defect')
  await expect(page.locator('[data-empty]')).toBeVisible()
  await search.fill('')
  await expect(page.locator('[data-row-key]:visible')).toHaveCount(79)
}

for (const width of [1440, 390]) test(`full processor sections and retained navigation at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 })
  await page.goto(`${base}/?view=no-progress&snapshot=${id}&responsibleQe=missing&page=4`)
  await expect(page.getByRole('heading', { name: 'Defects by QE', exact: true })).toBeVisible()
  expect(await page.locator('body').evaluate(node => getComputedStyle(node).backgroundImage)).toContain('radial-gradient')
  await expect(page.locator('.stats')).toContainText('78')
  await expect(page.locator('[data-search-status]')).toHaveText('Showing all 79 QE memberships across 78 unique issues')
  expect(await page.locator('[data-row-key]:visible').count()).toBe(79)
  expect(new Set(await page.locator('[data-row-key]:visible').evaluateAll(rows => rows.map(row => row.dataset.rowKey))).size).toBe(78)
  const group = page.locator('.qe-section').filter({ has: page.getByRole('heading', { name: 'yatong', exact: true }) })
  await expect(group.locator('[data-row-key]:visible')).toHaveCount(76)
  expect(await group.locator('[data-row-key]:visible').allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining('BCVE-076')]))
  await expect(page.locator('[aria-label="Group by"], [data-group-owner], .np-all, .np-pages')).toHaveCount(0)
  const screenshot = testInfo.outputPath(`${width === 390 ? 'mobile' : 'desktop'}.png`)
  await mkdir(dirname(screenshot), { recursive: true })
  await page.screenshot({ path: screenshot })
  const query = await checkQueriesAndCopy(page, group)
  await checkSearch(page, query)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const results = await new AxeBuilder({ page }).analyze()
  await writeFile(testInfo.outputPath(`${width}-accessibility.json`), JSON.stringify({ violations: results.violations }, null, 2))
  expect(results.violations).toEqual([])
  await page.getByRole('searchbox', { name: 'Search issue key or summary' }).fill('BCVE-001')
  await page.locator('.np-menu summary').click()
  const setting = page.getByRole('checkbox', { name: 'No progress 14 day reminder', exact: true })
  const nextSetting = !await setting.isChecked()
  await setting.setChecked(nextSetting)
  await expect(page.locator('[data-settings-status]')).toHaveText('Saved for all clients')
  await expect(setting).toBeVisible()
  await expect(setting).toBeChecked({ checked: nextSetting })
  await page.getByRole('link', { name: 'Audit journal', exact: true }).click()
  await expect(page.locator('body')).not.toHaveClass(/np-page/)
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Defects by QE' })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(id))
  await expect(page).toHaveURL(/q=BCVE-001/)
  await expect(page.getByRole('searchbox', { name: 'Search issue key or summary' })).toHaveValue('BCVE-001')
  await expect(page.locator('[data-row-key]:visible')).toHaveCount(2)
})

test('default entry, copy failure, source filters and unavailable recovery', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(`${base}/?view=no-progress`)
  await expect(page.getByRole('heading', { name: 'Defects by QE' })).toBeVisible()
  await expect(page.locator('[data-empty]')).toContainText('No issues meet the lifecycle threshold')
  await expect(page).toHaveURL(/snapshot=/)
  await page.goto(`${base}/?view=no-progress&snapshot=${id}`)
  await page.evaluate(() => {
    document.execCommand = () => false
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => new Promise(() => {}) } })
  })
  await page.locator('.root-actions [data-copy-jql]').click()
  await expect(page.locator('.root-export [data-copy-status]')).toContainText('Copy unavailable')
  await expect(page.locator('.root-export textarea')).toBeVisible()
  await expect(page.locator('.qe-section').first().locator('[data-row-key]:visible')).toHaveCount(76)
  const screenshot = testInfo.outputPath('query-preview.png')
  await mkdir(dirname(screenshot), { recursive: true })
  await page.screenshot({ path: screenshot })
  await page.goto(`${base}/?view=no-progress&snapshot=${'f'.repeat(64)}&q=missing`)
  await expect(page.getByRole('heading', { name: 'Snapshot unavailable' })).toBeVisible()
  await page.getByRole('link', { name: 'Open latest complete snapshot', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Defects by QE' })).toBeVisible()
})
