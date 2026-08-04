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
  const metadata = document.querySelector('.section-heading small')
  const currentStep = document.querySelector('.pipeline-step.current > span')
  const style = element => getComputedStyle(element)
  return {
    metadata: [style(metadata).color, style(metadata.closest('.panel')).backgroundColor],
    currentStep: [style(currentStep).color, style(currentStep).backgroundColor],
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

test('search-driven page selection removes its stale artifact review controls', async ({ page }) => {
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Release inventory' }).click()
  const rows = page.locator('tbody tr')
  await rows.first().getByRole('button').click()
  await page.locator('.artifact-choice').first().click()
  await expect(page.getByRole('button', { name: 'Open governed Reviews' })).toBeVisible()
  const nextFeature = await rows.nth(1).locator('strong').first().textContent()

  await page.getByRole('searchbox', { name: 'Search feature or artifact' }).fill(nextFeature)

  await expect(page.locator('.detail h2')).toHaveText(nextFeature)
  await expect(page.getByText('Select an artifact to preview its immutable content and digest.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open governed Reviews' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Submit feedback' })).toHaveCount(0)
})

test('throwing localStorage getter leaves bootstrap and toggles coherent', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get: () => { throw new DOMException('Storage denied', 'SecurityError') },
  }))

  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: '26.08 knowledge inventory' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Switch to white theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.getByRole('button', { name: 'Switch to black theme' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Switch to black theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('button', { name: 'Switch to white theme' })).toHaveAttribute('aria-pressed', 'false')
  expect(errors).toEqual([])
})

test('rendered metadata and current pipeline numbers meet WCAG AA in both themes', async ({ page }) => {
  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: '26.08 knowledge inventory' })).toBeVisible()
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await page.getByRole('button', { name: 'Switch to white theme' }).click()
    const pairs = await renderedContrast(page)
    expect(contrast(...pairs.metadata), `${theme} metadata`).toBeGreaterThanOrEqual(4.5)
    expect(contrast(...pairs.currentStep), `${theme} current step`).toBeGreaterThanOrEqual(4.5)
  }
})
