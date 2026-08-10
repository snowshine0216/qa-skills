import { expect, test } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../../lib/env.mjs'
import { startServer } from '../../server.mjs'
import { createReviewCenterFixture, seedReviewCenterStatuses } from './reviewCenterFixtures.mjs'
import {
  inspectReviewActionDialog,
  inspectInventoryRows,
  inspectReviewCenterRows,
  REVIEW_CENTER_THEMES,
  REVIEW_CENTER_VIEWPORTS,
  writeReviewCenterCorrectionEvidence,
} from './reviewCenterCorrectionEvidence.mjs'
import { reviewCenterAcceptanceEvidence } from '../reviewCenterAcceptanceEvidence.mjs'

const evidenceRoot = join(resolveMainWorktreeRoot({ allowFallback: true }), 'output', 'playwright', 'knowledge-review-center', 'stage-6')
let fixture, server, baseURL
const testResults = []
const consoleDiagnostics = []
const failedRequests = []
const correctionEvidenceRoot = join(process.cwd(), 'output', 'playwright', 'knowledge-review-center', 'ui-corrections')

const monitorPage = page => {
  page.on('console', message => {
    if (message.type() === 'error' && !/\b(409|500)\b/.test(message.text())) consoleDiagnostics.push(`${test.info().title}: ${message.text()}`)
  })
  page.on('requestfailed', request => failedRequests.push({ test: test.info().title, url: request.url(), error: request.failure()?.errorText ?? 'unknown' }))
}

test.beforeAll(async () => {
  fixture = await createReviewCenterFixture()
  server = await startServer({ testRoots: fixture.roots, port: 0, syncMode: 'fixture' })
  baseURL = `http://127.0.0.1:${server.address().port}`
  const artifacts = await (await fetch(`${baseURL}/api/artifacts`)).json()
  await seedReviewCenterStatuses(fixture, artifacts.artifacts)
  await mkdir(evidenceRoot, { recursive: true })
})

test.afterAll(async () => {
  const passed = testResults.every(result => result.status === 'passed')
  const summary = reviewCenterAcceptanceEvidence.map(({ id, criterion, proof }) => (
    `## Acceptance criterion ${id}: ${criterion}\n\n${(Array.isArray(proof) ? proof : [proof]).map(item => `Proof: ${item.assertion}`).join('\n')}`
  )).join('\n\n')
  await Promise.all([
    writeFile(join(evidenceRoot, 'results.json'), `${JSON.stringify({ status: passed ? 'passed' : 'failed', summary: { complete: passed }, tests: testResults, acceptance_ids: fixture.acceptanceIds }, null, 2)}\n`),
    writeFile(join(evidenceRoot, 'acceptance-evidence.json'), `${JSON.stringify(reviewCenterAcceptanceEvidence, null, 2)}\n`),
    writeFile(join(evidenceRoot, 'review-summary.md'), `# Review Center Stage 6 evidence\n\n${summary}\n`),
    writeFile(join(evidenceRoot, 'console.txt'), consoleDiagnostics.length ? `${consoleDiagnostics.join('\n')}\n` : 'Unexpected console diagnostics: 0\n'),
    writeFile(join(evidenceRoot, 'failed-requests.json'), `${JSON.stringify(failedRequests, null, 2)}\n`),
  ])
  await new Promise(resolveClose => server.close(resolveClose))
  await fixture.dispose()
})

test.beforeEach(async ({ page }) => {
  await fixture.resetReviewCenterState()
  const artifacts = await (await fetch(`${baseURL}/api/artifacts`)).json()
  await seedReviewCenterStatuses(fixture, artifacts.artifacts)
  monitorPage(page)
})

test.afterEach(async ({}, testInfo) => {
  await fixture.assertImmutableStaging()
  testResults.push({ title: testInfo.title, status: testInfo.status, duration_ms: testInfo.duration })
})

test('review center exposes every lifecycle status and all action paths', async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Review Center' })).toBeVisible()
  for (const status of fixture.statuses) {
    await page.locator('#review-center-status').selectOption({ label: status })
    await expect(page.locator('.review-center-list')).toBeVisible()
  }
  await page.locator('#review-center-status').selectOption('Needs review')
  await expect(page.getByRole('button', { name: 'Approve' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Request changes' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reject' }).first()).toBeVisible()
  await page.locator('#review-center-status').selectOption('Draft')
  await expect(page.getByRole('button', { name: 'Promote' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Request changes' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reject' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Feedback' }).first()).toBeVisible()
  await page.locator('#review-center-status').selectOption('Needs review')
  await page.getByRole('button', { name: 'Feedback' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('textbox', { name: 'Required operator comment' })).toBeFocused()
  await expect(dialog.getByRole('button', { name: /Confirm feedback/i })).toBeDisabled()
  await page.screenshot({ path: join(evidenceRoot, 'review-center-queue.png'), fullPage: true })
  await writeFile(join(evidenceRoot, 'review-center-snapshot.txt'), await page.locator('body').innerText())
})

test('inline Review Center keeps transition controls and confirmation semantics', async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Needs review')
  const row = page.locator('.review-center-row').filter({ hasText: 'Needs review' }).first()

  await row.getByRole('button', { name: 'Show knowledge content' }).click()
  await expect(row.locator('.markdown-preview')).toBeVisible()
  await expect(row.locator('.markdown-preview')).toHaveCSS('overflow-y', 'auto')
  await expect(row.getByRole('button', { name: 'Approve' })).toBeDisabled()

  const rationale = row.getByLabel('Required rationale')
  await rationale.fill('Evidence matches the legacy result.')
  await row.getByRole('button', { name: 'Approve' }).click()

  const dialog = page.locator('.review-action-dialog')
  await expect(dialog).toContainText('Evidence matches the legacy result.')
  await expect(dialog.getByRole('textbox', { name: 'Required operator comment' })).toHaveValue('Evidence matches the legacy result.')
})

test('review dialogs disambiguate same-basename artifacts with exact path and current/result statuses', async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Needs review')
  for (const artifact of fixture.sameBasenameArtifacts) {
    const row = page.locator('.review-center-row').filter({ has: page.getByText(artifact.artifact_id, { exact: true }) })
    await expect(row).toHaveCount(1)
    await row.getByRole('button', { name: 'Feedback', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading')).toHaveText('advanced-sort.json')
    await expect(dialog).toContainText(artifact.path)
    await expect(dialog).toContainText('Current: Needs review')
    await expect(dialog).toContainText('Result: Status unchanged')
    await dialog.getByRole('button', { name: 'Close' }).click()
  }
})

test('production-length layout stays collision-free across responsive themes', async ({ browser }) => {
  test.setTimeout(90_000)
  for (const viewport of REVIEW_CENTER_VIEWPORTS) {
    for (const theme of REVIEW_CENTER_THEMES) {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
      const page = await context.newPage()
      monitorPage(page)
      await page.addInitScript(selected => localStorage.setItem('qa-knowledge-dashboard-theme', selected), theme)
      await page.goto(baseURL)
      await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()
      await expect(page.locator('.inventory-stats .inventory-stat')).toHaveCount(8)
      const inventoryGeometry = await inspectInventoryRows(page.locator('.inventory-row'))
      expect(inventoryGeometry.valid).toBe(true)
      expect(inventoryGeometry.path_layout_valid).toBe(true)
      await writeReviewCenterCorrectionEvidence({ page, outputRoot: correctionEvidenceRoot, state: 'inventory', viewport: viewport.id, theme })
      await page.getByRole('button', { name: 'Review Center', exact: true }).click()
      const rows = page.locator('.review-center-row')
      await expect(rows).not.toHaveCount(0)
      const rowGeometry = await inspectReviewCenterRows(rows)
      expect(rowGeometry.valid).toBe(true)
      expect(rowGeometry.results.every(result => result.valid)).toBe(true)
      await writeReviewCenterCorrectionEvidence({ page, outputRoot: correctionEvidenceRoot, state: 'queue', viewport: viewport.id, theme })
      const productionRow = rows.filter({ hasText: fixture.productionLengthArtifact.artifact_id })
      await expect(productionRow).toHaveCount(1)
      await productionRow.getByRole('button', { name: 'Feedback', exact: true }).click()
      const dialog = page.getByRole('dialog')
      const dialogGeometry = await inspectReviewActionDialog(dialog)
      expect(dialogGeometry.valid).toBe(true)
      expect(dialogGeometry.heading_close_overlap_px).toBe(0)
      await writeReviewCenterCorrectionEvidence({ page, outputRoot: correctionEvidenceRoot, state: 'dialog', viewport: viewport.id, theme })
      await context.close()
    }
  }
})

test('390px Inventory keeps summary cards and every filter control usable within the fixture viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(baseURL)
  await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()

  const cardLayout = await page.locator('.inventory-stats').evaluate(container => {
    const bounds = container.getBoundingClientRect()
    return [...container.querySelectorAll('.inventory-stat')].map(card => {
      const box = card.getBoundingClientRect()
      return {
        contained: box.left >= bounds.left - 1 && box.right <= bounds.right + 1,
        withinViewport: box.left >= -1 && box.right <= window.innerWidth + 1,
        overflow: card.scrollWidth - card.clientWidth,
      }
    })
  })
  expect(cardLayout).toHaveLength(8)
  expect(cardLayout).toEqual(expect.arrayContaining([expect.objectContaining({ contained: true, overflow: 0 })]))
  expect(cardLayout.every(card => card.contained && card.withinViewport && card.overflow <= 1)).toBe(true)

  const controls = [
    page.getByRole('searchbox', { name: 'Search inventory' }), page.locator('#inventory-status'),
    page.locator('#inventory-type'), page.locator('#inventory-sort'),
  ]
  for (const control of controls) {
    await expect(control).toBeVisible()
    await expect(control).toBeEnabled()
    const layout = await control.evaluate(element => {
      const box = element.getBoundingClientRect()
      const container = element.closest('.inventory-controls').getBoundingClientRect()
      return {
        minHeight: Number.parseFloat(getComputedStyle(element).minHeight),
        overflow: element.scrollWidth - element.clientWidth,
        contained: box.left >= container.left - 1 && box.right <= container.right + 1,
        withinViewport: box.left >= -1 && box.right <= window.innerWidth + 1,
      }
    })
    expect(layout.minHeight).toBeGreaterThanOrEqual(44)
    expect(layout.overflow).toBeLessThanOrEqual(1)
    expect(layout.contained).toBe(true)
    expect(layout.withinViewport).toBe(true)
  }
})

test('blank comments are rejected and close restores the action trigger', async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Needs review')
  const trigger = page.getByRole('button', { name: 'Approve' }).first()
  await trigger.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: /Confirm approve/i })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(trigger).toBeFocused()
})

test('submits Promote and dismisses the durable success banner', async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Draft')
  await page.getByRole('button', { name: 'Promote', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Required operator comment' }).fill('Ready for publication.')
  await dialog.getByRole('button', { name: /Confirm promote/i }).click()
  await expect(page.locator('.notice')).toContainText('durable action result')
  await page.getByRole('button', { name: 'Dismiss message' }).click()
  await expect(page.locator('.notice')).toHaveCount(0)
})

test('shows submitted feedback first without reloading Review Center', async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Needs review')
  await page.getByRole('button', { name: 'Feedback', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Required operator comment' }).fill('Newest feedback evidence.')
  await dialog.locator('[data-action="confirm-review-action"]').click()
  await page.getByRole('tab', { name: 'Feedback', exact: true }).click()
  await expect(page.locator('#review-center-panel-feedback')).toContainText('Newest feedback evidence.')
})

;[
  ['Approve', 'Evidence meets the review criteria.'],
  ['Request changes', 'Clarify the reuse boundary.'],
  ['Reject', 'The artifact is too specific.'],
  ['Feedback', 'Retain the linked source evidence.'],
].forEach(([action, comment]) => test(`submits ${action} through the confirmation dialog`, async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Needs review')
  await page.getByRole('button', { name: action, exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Required operator comment' }).fill(comment)
  await dialog.locator('[data-action="confirm-review-action"]').click()
  await expect(page.locator('.notice')).toContainText('durable action result')
}))

test('keeps a real stale draft action dialog open for correction', async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Draft')
  await page.getByRole('button', { name: 'Promote', exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Required operator comment' }).fill('Ready for the next stage.')
  await fixture.makeDraftStale()
  await dialog.getByRole('button', { name: /Confirm promote/i }).click()
  await expect(dialog).toContainText('Draft is stale')
  await expect(dialog.getByRole('textbox', { name: 'Required operator comment' })).toBeFocused()
})
