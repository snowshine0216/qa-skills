import { expect, test } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { startServer } from '../server.mjs'

const MAIN_ROOT = process.env.QPO_DASHBOARD_MAIN_ROOT || '/Users/xuyin/Documents/Repository/qa-skills'
const EVIDENCE_ROOT = process.env.QPO_DASHBOARD_EVIDENCE_ROOT
  || join(MAIN_ROOT, 'output/playwright/error-analysis-dashboard')
const FEATURE = 'BCVE-6124'
const RUN_ID = 'pq-golden-backtest-v1--BCVE-6124--unified--t1--a1'
const QPO_RUN_DIR = join(MAIN_ROOT, 'output/plan-quality/golden-backtest-v1/trials/BCVE-6124/unified/trial-1/attempt-1/qpo')

let server
let baseUrl

test.beforeAll(async () => {
  expect(existsSync(QPO_RUN_DIR), `retained Stage 3 canary is required at ${QPO_RUN_DIR}`).toBe(true)
  mkdirSync(EVIDENCE_ROOT, { recursive: true })
  server = startServer({ mainRoot: MAIN_ROOT, port: 0, floor: null })
  await new Promise(resolve => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

test.afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve))
})

const noDocumentOverflow = page => page.evaluate(() => {
  const clientWidth = document.documentElement.clientWidth
  const clippedByAncestor = node => {
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(parent).overflowX)) return true
    }
    return false
  }
  return {
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth,
    overflowers: [...document.querySelectorAll('body *')]
      .filter(node => node.getBoundingClientRect().right > clientWidth + 1 && !clippedByAncestor(node))
      .slice(0, 8)
      .map(node => `${node.tagName.toLowerCase()}.${node.className}:${node.textContent.trim().slice(0, 80)}`),
  }
})

test('the retained paused canary is readable at desktop and mobile widths', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: 'All features', exact: true })).toBeVisible()

  const featureRow = page.getByRole('row').filter({ hasText: FEATURE }).first()
  await expect(featureRow.getByText('plan-quality trial', { exact: true })).toBeVisible()
  await expect(featureRow.getByText('unscored canary', { exact: true })).toBeVisible()
  await featureRow.click()

  const runRow = page.getByRole('row').filter({ hasText: RUN_ID })
  await expect(runRow.locator('.trial-coordinate')).toContainText('golden-backtest-v1 · BCVE-6124 / unified / trial 1 / attempt 1')
  await runRow.click()

  await expect(page.getByRole('heading', { name: RUN_ID, exact: true })).toBeVisible()
  await expect(page.getByText('Read-only dashboard source · no run or resume controls.', { exact: true })).toBeVisible()
  await expect(page.locator('#L2').getByText('qpo_paused', { exact: true }).first()).toBeVisible()
  const phase5a = page.locator('.ph[data-stage="phase5a"]')
  await phase5a.locator('.ph-hd').click()
  await expect(phase5a).toContainText(/recorded|failed|validator/i)
  expect(await noDocumentOverflow(page)).toMatchObject({ scrollWidth: 1440, clientWidth: 1440, overflowers: [] })
  await page.screenshot({ path: join(EVIDENCE_ROOT, 'plan-quality-trial-desktop.png') })

  const artifactName = 'context/validator_feedback_phase5a_BCVE-6124.md'
  const artifact = page.locator('#artifacts a').filter({ hasText: artifactName })
  await artifact.scrollIntoViewIfNeeded()
  await artifact.click()
  const artifactViewer = page.getByLabel('Artifact viewer')
  await expect(artifactViewer.getByRole('heading', { name: artifactName, exact: true })).toBeVisible()
  await expect(artifactViewer.getByText('unscored canary', { exact: true })).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(artifactViewer.getByText('golden-backtest-v1 · BCVE-6124 / unified / trial 1 / attempt 1', { exact: true })).toBeVisible()
  expect(await noDocumentOverflow(page)).toMatchObject({ scrollWidth: 390, clientWidth: 390, overflowers: [] })
  await page.screenshot({ path: join(EVIDENCE_ROOT, 'plan-quality-trial-mobile.png'), fullPage: true })
})
