import { expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../../lib/env.mjs'
import { createDashboardRoots } from '../../lib/dashboardRoots.mjs'
import { startServer } from '../../server.mjs'
import { seedLegacyEvaluation } from './knowledgeOpsFixture.mjs'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..', '..')
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
let stateRoot, server, baseUrl

const closeServer = value => new Promise(resolveClose => value.close(resolveClose))
const openDashboard = async page => {
  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()
}

test.use({ reducedMotion: 'reduce' })

test.beforeAll(async () => {
  stateRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-browser-'))
  const evaluationRoot = join(stateRoot, 'evaluation')
  await seedLegacyEvaluation(evaluationRoot)
  const roots = Object.freeze({
    ...createDashboardRoots({ codeRoot: repoRoot, mainRoot }),
    stateRoot,
    syncRoot: join(stateRoot, 'sync'),
    evaluationRoot,
  })
  server = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

test.afterAll(async () => {
  await closeServer(server)
  rmSync(stateRoot, { recursive: true, force: true })
})

test('recorded empty evaluation state remains usable through the current destinations', async ({ page }) => {
  const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-empty-browser-'))
  const roots = Object.freeze({
    ...createDashboardRoots({ codeRoot: repoRoot, mainRoot }),
    stateRoot: join(isolatedRoot, 'state'),
    syncRoot: join(isolatedRoot, 'sync'),
    evaluationRoot: join(isolatedRoot, 'evaluation'),
  })
  const isolated = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  try {
    const url = `http://127.0.0.1:${isolated.address().port}`
    await page.goto(url)
    await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()
    const summary = await page.request.get(`${url}/api/summary`).then(response => response.json())
    expect(summary.roots).toMatchObject({ evaluation_root: roots.evaluationRoot, state_root: roots.stateRoot })
    await page.getByRole('button', { name: 'Evaluations', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Evaluations' })).toBeVisible()
    await expect(page.locator('.evaluation-suite-card')).toHaveCount(4)
    await expect(page.locator('.evaluation-history')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add evaluation case' })).toBeEnabled()
  } finally {
    await closeServer(isolated)
    rmSync(isolatedRoot, { recursive: true, force: true })
  }
})

test('explicit themes and the five current destinations survive reload', async ({ page }) => {
  await openDashboard(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  for (const destination of ['Inventory', 'Sync', 'Evaluations', 'Retrieval lab', 'Activity']) {
    await page.getByRole('button', { name: destination, exact: true }).click()
    await expect(page.locator('.nav [aria-current="page"]')).toHaveText(destination)
  }
})

test('artifact detail opens on content and records feedback without changing status', async ({ page }) => {
  await openDashboard(page)
  const row = page.locator('.inventory-row').filter({ hasText: 'session-timeout-handling' }).first()
  await expect(row).toContainText('processed')
  await row.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab')).toHaveText(['Knowledge content', 'Lineage', 'Review & feedback'])
  await expect(dialog.getByRole('tab', { name: 'Knowledge content' })).toHaveAttribute('aria-selected', 'true')
  await expect(dialog.getByRole('tab', { name: 'Summary' })).toHaveCount(0)
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  await dialog.getByRole('textbox', { name: 'Required feedback' }).fill('Retain explicit relogin recovery guidance.')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(dialog.getByRole('status')).toContainText('Artifact status remains processed')
  await page.keyboard.press('Escape')
  await expect(row).toContainText('processed')
})

test('inventory and preview APIs retain explicit feedback and governance capabilities', async ({ request }) => {
  const inventory = await request.get(`${baseUrl}/api/artifacts`).then(response => response.json())
  expect(inventory.artifacts.length).toBeGreaterThan(50)
  expect(inventory.artifacts.every(item => item.feedback_allowed === true)).toBe(true)
  const immutable = inventory.artifacts.find(item => item.status === 'processed')
  const preview = await request.get(`${baseUrl}/api/artifacts/${encodeURIComponent(immutable.artifact_id)}/preview`).then(response => response.json())
  expect(preview).toMatchObject({ feedback_allowed: true, governable: false, review: { governable: false, available_actions: [] } })
})

test('legacy evaluation evidence remains inspectable through the current catalog', async ({ page }) => {
  await openDashboard(page)
  await page.getByRole('button', { name: 'Evaluations', exact: true }).click()
  await expect(page.locator('.evaluation-history')).toContainText('legacy-v1-all-fixture')
  const firstCase = page.locator('.evaluation-case-row').first()
  await firstCase.click()
  await expect(page.getByRole('dialog')).toContainText('Objective pass gates')
  await expect(page.getByRole('button', { name: 'Close evaluation case' })).toBeFocused()
})

test('narrow artifact workflow keeps tabs content and feedback inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDashboard(page)
  await page.locator('.inventory-row').filter({ hasText: 'session-timeout-handling' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const contentTab = dialog.getByRole('tab', { name: 'Knowledge content' })
  await contentTab.focus()
  await page.keyboard.press('ArrowRight')
  await expect(dialog.getByRole('tab', { name: 'Lineage' })).toBeFocused()
  await page.keyboard.press('End')
  await expect(dialog.getByRole('tab', { name: 'Review & feedback' })).toBeFocused()
  await expect(dialog.getByRole('textbox', { name: 'Required feedback' })).toBeVisible()
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
})
