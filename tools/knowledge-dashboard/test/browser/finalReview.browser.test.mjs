import { expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startServer } from '../../server.mjs'
import { createDashboardRoots } from '../../lib/dashboardRoots.mjs'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..', '..')
let stateRoot, server, baseUrl

const luminance = rgb => rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => value / 255)
  .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
const contrast = (foreground, background) => {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (values[0] + 0.05) / (values[1] + 0.05)
}
const renderedContrast = page => page.evaluate(() => {
  const title = document.querySelector('.row-title')
  const style = element => getComputedStyle(element)
  return {
    title: [style(title).color, style(title.closest('.inventory-list')).backgroundColor],
  }
})

test.use({ reducedMotion: 'reduce' })
test.beforeAll(async () => {
  stateRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-final-review-'))
  const roots = Object.freeze({
    ...createDashboardRoots({ codeRoot: repoRoot, mainRoot: repoRoot }),
    stateRoot,
    syncRoot: join(stateRoot, 'sync'),
  })
  server = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})
test.afterAll(async () => {
  await new Promise(resolveClose => server.close(resolveClose))
  rmSync(stateRoot, { recursive: true, force: true })
})

test('inventory search closes over the current artifact selection without removed feedback controls', async ({ page }) => {
  await page.goto(baseUrl)
  const row = page.locator('.inventory-row').first()
  await row.click()
  await expect(page.getByRole('dialog').getByRole('tab')).toHaveText(['Knowledge content', 'Lineage'])
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Submit feedback' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  const nextTitle = await page.locator('.row-title').nth(1).textContent()
  await page.getByRole('searchbox', { name: 'Search inventory' }).fill(nextTitle)
  await expect(page.locator('.inventory-row')).toHaveCount(1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Submit feedback' })).toHaveCount(0)
})

test('Golden Plan comparison remains visibly unavailable without a runnable action', async ({ page }) => {
  const requests = []
  page.on('request', request => {
    if (request.method() !== 'GET') requests.push(`${request.method()} ${new URL(request.url()).pathname}`)
  })
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()
  await page.locator('.golden-plan-row').first().click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Compare backtest plan' })).toBeDisabled()
  await expect(dialog.getByRole('button', { name: /run|replay|score/i })).toHaveCount(0)
  expect(requests).toEqual([])
})

test('throwing localStorage getter leaves bootstrap and toggles coherent', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get: () => { throw new DOMException('Storage denied', 'SecurityError') },
  }))

  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.getByRole('button', { name: 'Switch to dark theme' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})

test('rendered inventory titles meet WCAG AA in both themes', async ({ page }) => {
  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await page.getByRole('button', { name: 'Switch to light theme' }).click()
    const pairs = await renderedContrast(page)
    expect(contrast(...pairs.title), `${theme} title`).toBeGreaterThanOrEqual(4.5)
  }
})
