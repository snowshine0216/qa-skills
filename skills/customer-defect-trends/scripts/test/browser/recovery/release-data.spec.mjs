import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'

const MEMBERS = Object.freeze({ '25.12': ['F12-A', 'F12-B'], '25.11': ['F11-A'], '25.08': ['F08-A'] })
const expect = baseExpect.configure({ timeout: 2_000 })
let harness
let outputRoot

const rows = page => page.locator('[data-feature-details] tbody tr')
const select = async (page, release) => {
  await page.getByRole('button', { name: release, exact: true }).click()
  await expect(page.locator('[data-feature-details]')).toHaveAttribute('data-selected-release', release)
}
const expectMembers = async (page, release, members) => {
  await select(page, release)
  await expect(rows(page).locator('td:first-child')).toHaveText(members)
}
const screenshot = async (page, info, name) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
}

test.beforeAll(async () => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-stage1-'))
  harness = await startPersistedServer({ outputRoot, stage1: true })
})

test.afterAll(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
})

test.beforeEach(async ({ page }) => {
  await page.goto(harness.url, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  await page.getByRole('tab', { name: 'Released changes' }).click()
  await expect(page.getByRole('tab', { name: 'Released changes' })).toHaveAttribute('aria-current', 'page')
})

test('default-and-explicit-release-have-identical-members', async ({ page }) => {
  const defaults = await page.evaluate(() => fetch('/api/manager').then(response => response.json()))
  const explicit = await page.evaluate(() => fetch('/api/manager?release=25.12').then(response => response.json()))
  expect(defaults.features.rows.map(row => row.key)).toEqual(MEMBERS['25.12'])
  expect(defaults.context).toEqual(explicit.context)
  await expectMembers(page, '25.12', MEMBERS['25.12'])
})

test('three-inventories-survive-reload', async ({ page }, testInfo) => {
  for (const [release, members] of Object.entries(MEMBERS)) {
    await expectMembers(page, release, members)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expectMembers(page, release, members)
  }
  await expect(page.locator('[data-feature-release]')).toHaveCount(6)
  await screenshot(page, testInfo, 'three-inventories')
})

test('legacy-capture-shows-unknown-certification', async ({ page }, testInfo) => {
  await expectMembers(page, '25.12', MEMBERS['25.12'])
  await screenshot(page, testInfo, 'legacy-capture')
  await expect(page.locator('[data-feature-certification]')).toContainText('unknown')
  await expect(page.locator('[data-feature-bundle-version]')).toContainText('s1-25.12')
  await expect(page.locator('[data-feature-source-revision]')).toHaveText(/^[a-f0-9]{64}$/)
})

test('optional-test-gap-does-not-hide-Features', async ({ page }, testInfo) => {
  await expectMembers(page, '25.12', MEMBERS['25.12'])
  await screenshot(page, testInfo, 'optional-test-gap')
  await expect(page.locator('[data-feature-evidence]')).toContainText('not collected')
  await expect(rows(page)).toHaveCount(2)
})

test('corrupt-bundle-is-not-zero', async ({ page }, testInfo) => {
  await select(page, '25.05')
  await expect(page.locator('[data-feature-inventory-state]')).toContainText('failed')
  await expect(page.locator('[data-feature-count]')).toHaveText('Unknown')
  await expect(rows(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /Metrics — Jira Release 25\.05/ })).toContainText('census unavailable')
  await screenshot(page, testInfo, 'corrupt-bundle')
})

test('known-zero-differs-from-uncollected', async ({ page }, testInfo) => {
  await select(page, '25.07')
  await expect(page.locator('[data-feature-count]')).toHaveText('0')
  await expect(page.locator('[data-feature-certification]')).toContainText('Certified')
  await select(page, '25.06')
  await expect(page.locator('[data-feature-count]')).toHaveText('Unknown')
  await expect(page.locator('[data-feature-inventory-state]')).toContainText('not collected')
  await screenshot(page, testInfo, 'known-zero-uncollected')
})
