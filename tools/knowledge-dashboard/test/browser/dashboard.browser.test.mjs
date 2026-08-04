import { expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startServer } from '../../server.mjs'

const repoRoot = resolve(import.meta.dirname, '..', '..', '..', '..')
const evidenceRoot = join(repoRoot, 'output', 'verification', 'confluence-corpus', 's7')
let stateRoot
let server
let baseUrl

test.use({ reducedMotion: 'reduce' })

test.beforeAll(async () => {
  stateRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-browser-'))
  mkdirSync(evidenceRoot, { recursive: true })
  server = await startServer({ repoRoot, stateRoot, port: 0, syncMode: 'fixture' })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

test.afterAll(async () => {
  await new Promise(resolveClose => server.close(resolveClose))
  rmSync(stateRoot, { recursive: true, force: true })
})

test('release inventory previews and reviews an immutable generated artifact', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(baseUrl)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByRole('button', { name: 'Switch to white theme' })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('heading', { name: '26.08 knowledge inventory' })).toBeVisible()
  await expect(page.locator('.metric').filter({ hasText: 'Knowledge artifacts' })).toContainText('goldens in evaluation')
  await page.getByRole('button', { name: 'Release inventory' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search feature or artifact' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Needs attention/ })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.operations-summary')).toHaveCount(1)
  await expect(page.locator('.pipeline')).toHaveCount(1)
  await expect(page.getByRole('heading', { name: '26.08 Feature QA Summary' })).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(17)
  await page.locator('tbody tr').filter({ hasText: 'BCIN-8194' }).getByRole('button').click()
  await expect(page.locator('.detail')).toContainText('object:document')
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-release-26.08-1440.png'), fullPage: true })
  await page.locator('.artifact-choice').first().click()
  await expect(page.locator('.preview')).toContainText('sha256:')
  await expect(page.locator('.preview pre')).toContainText('QA Summary')
  await page.getByRole('button', { name: 'Approve selected' }).click()
  await expect(page.locator('.notice')).toContainText('nothing was published')
  await page.locator('#feedback-note').fill('Keep document as a product-object facet and add a privilege retrieval check.')
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(page.locator('.notice')).toContainText('apply-feedback remains required')
  await page.locator('.review').scrollIntoViewIfNeeded()
  await expect(page.locator('.review')).toBeInViewport()
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-artifact-review-1440.png') })
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-artifact-detail-1440.png'), fullPage: true })
})

test('configured sync progresses once and reconnects after reload', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Sync 26.08' }).click()
  await expect(page.getByRole('button', { name: 'Syncing…' })).toBeDisabled()
  await expect(page.locator('.sync-panel progress')).toHaveAttribute('value', /[1-9]/)
  const runId = await page.locator('.sync-panel small').textContent()
  await page.reload()
  await expect(page.locator('.sync-panel')).toContainText(runId.match(/Run ([^ ]+)/)[1])
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-sync-progress-1440.png'), fullPage: true })
  await expect(page.locator('.sync-panel')).toContainText('complete', { timeout: 10_000 })
  const runs = await page.request.get(`${baseUrl}/api/sync-runs`).then(response => response.json())
  expect(runs.runs).toHaveLength(1)
})

test('every artifact is previewable and evaluation/retrieval evidence is drillable', async ({ page }) => {
  await page.goto(baseUrl)
  const previewResults = await page.evaluate(async () => {
    const artifacts = await fetch('/api/artifacts').then(response => response.json())
    return Promise.all(artifacts.artifacts.map(async artifact => ({
      id: artifact.artifact_id,
      status: (await fetch(`/api/artifacts/${encodeURIComponent(artifact.artifact_id)}/preview`)).status,
    })))
  })
  expect(previewResults).toHaveLength(132)
  expect(previewResults.filter(result => result.status !== 200)).toEqual([])

  await page.getByRole('button', { name: 'Knowledge artifacts' }).click()
  const selectedArtifact = page.locator('.artifact-choice').first()
  await selectedArtifact.click()
  await expect(selectedArtifact).toHaveClass(/\bselected\b/)
  await expect(selectedArtifact).toHaveAttribute('aria-pressed', 'true')
  await expect(selectedArtifact).toBeVisible()

  await page.getByRole('button', { name: 'Evaluation' }).click()
  await page.locator('.run-card').filter({ hasText: 'all' }).first().click()
  await expect(page.locator('.eval-artifacts button')).toHaveCount(4)
  await page.locator('.eval-artifacts button').filter({ hasText: 'html' }).click()
  await expect(page.locator('.detail pre')).toContainText('<!doctype html>')
  await expect(page.locator('.case-list button')).toHaveCount(33)
  await page.locator('.case-list button').filter({ hasText: 'P0-document-object' }).click()
  await expect(page.locator('.detail')).toContainText('knowledge:dashboard')
  await page.getByRole('button', { name: 'Retrieval lab' }).click()
  await page.getByRole('button', { name: 'Replay selected case' }).click()
  await expect(page.locator('main')).toContainText('digest matched')
  await expect(page.locator('main code')).toHaveText(/^[a-f0-9]{64}$/)
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-retrieval-feedback.png'), fullPage: true })
})

test('overview and narrow release layout keep critical controls usable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: '26.08 knowledge inventory' })).toBeVisible()
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-overview-1440.png'), fullPage: true })
  await page.setViewportSize({ width: 768, height: 1000 })
  await page.getByRole('button', { name: 'Release inventory' }).click()
  await expect(page.getByRole('button', { name: /Sync 26.08/ })).toBeVisible()
  await expect(page.locator('.detail')).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-narrow-768.png'), fullPage: true })
})
