import { chromium, expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startServer } from '../../server.mjs'
import { createDashboardRoots } from '../../lib/dashboardRoots.mjs'
import { resolveMainWorktreeRoot } from '../../../../lib/env.mjs'
import { assertNarrowFeedbackLayout } from './layoutAssertions.mjs'
import { seedLegacyEvaluation } from './knowledgeOpsFixture.mjs'
const repoRoot = resolve(import.meta.dirname, '..', '..', '..', '..')
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const evidenceRoot = join(mainRoot, 'output', 'verification', 'confluence-corpus', 's7')
const stageOneEvidenceRoot = join(mainRoot, 'output', 'verification', 'knowledge-dashboard-evaluation-workflow', 's1')
const stageTwoEvidenceRoot = join(mainRoot, 'output', 'verification', 'knowledge-dashboard-evaluation-workflow', 's2')
const stageThreeEvidenceRoot = join(mainRoot, 'output', 'verification', 'knowledge-dashboard-evaluation-workflow', 's3')
const stageFourEvidenceRoot = join(mainRoot, 'output', 'verification', 'knowledge-dashboard-evaluation-workflow', 's4')
let stateRoot, server, baseUrl
const themeKey = 'qa-knowledge-dashboard-theme'
const syncFixture = status => ({
  schema_version: 1, run_id: `fixture-${status}`, source_id: 'cqt-feature-qa', release: '26.08', status,
  stage: `${status} fixture`, percent: 41, completed: 7, total: 17, error: status === 'failed' ? 'Fixture sync failed' : null, blockers: [], progress_history: [],
})
const queuedFixture = status => ({ ...syncFixture(status), status: 'queued', stage: 'queued recovery' })
const routeSyncFixture = async (page, status, posts) => page.route('**/api/sync-runs**', async route => {
  const request = route.request(), path = new URL(request.url()).pathname
  if (request.method() === 'POST') {
    posts.push(path)
    return route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify(queuedFixture(status)) })
  }
  const body = path === '/api/sync-runs' ? { runs: [syncFixture(status)] } : queuedFixture(status)
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
})
const reviewBcin8194Artifact = async page => {
  await page.locator('tbody tr').filter({ hasText: 'BCIN-8194' }).getByRole('button').click()
  await expect(page.locator('.detail')).toContainText('object:document')
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-release-26.08-1440.png'), fullPage: true })
  await page.locator('.artifact-choice').first().click()
  await expect(page.locator('.preview')).toContainText('sha256:')
  await expect(page.locator('.preview pre')).toContainText('QA Summary')
  await expect(page.getByRole('button', { name: 'Open governed Reviews' })).toBeVisible()
  await page.locator('#feedback-note').fill('Keep document as a product-object facet and add a privilege retrieval check.')
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(page.locator('.notice')).toContainText('apply-feedback remains required')
  await page.locator('.review').scrollIntoViewIfNeeded()
  await expect(page.locator('.review')).toBeInViewport()
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-artifact-review-1440.png') })
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-artifact-detail-1440.png'), fullPage: true })
}
test.use({ reducedMotion: 'reduce' })
test.beforeAll(async () => {
  stateRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-browser-'))
  mkdirSync(evidenceRoot, { recursive: true })
  mkdirSync(stageTwoEvidenceRoot, { recursive: true })
  mkdirSync(stageThreeEvidenceRoot, { recursive: true })
  mkdirSync(stageFourEvidenceRoot, { recursive: true })
  const evaluationRoot = join(stateRoot, 'evaluation')
  await seedLegacyEvaluation(evaluationRoot)
  const baseRoots = createDashboardRoots({ codeRoot: repoRoot, mainRoot })
  const roots = Object.freeze({
    ...baseRoots,
    stateRoot,
    syncRoot: join(stateRoot, 'sync'),
    evaluationRoot,
  })
  server = await startServer({ testRoots: roots, port: 0, syncMode: 'fixture' })
  baseUrl = `http://127.0.0.1:${server.address().port}`
})
test('recorded empty state remains usable as an isolated compatibility case', async ({ page }) => {
  const isolatedRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-empty-browser-'))
  const baseRoots = createDashboardRoots({ codeRoot: repoRoot, mainRoot })
  const emptyRoots = Object.freeze({ ...baseRoots, stateRoot: join(isolatedRoot, 'state'), syncRoot: join(isolatedRoot, 'sync'), evaluationRoot: join(isolatedRoot, 'evaluation') })
  const emptyServer = await startServer({ testRoots: emptyRoots, port: 0, syncMode: 'fixture' })
  const emptyUrl = `http://127.0.0.1:${emptyServer.address().port}`
  mkdirSync(stageOneEvidenceRoot, { recursive: true })
  try {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto(emptyUrl)
    const summary = await page.request.get(`${emptyUrl}/api/summary`).then(response => response.json())
    expect(summary.roots).toMatchObject({
      evaluation_root: emptyRoots.evaluationRoot,
      state_root: emptyRoots.stateRoot,
    })
    await expect(page.getByRole('heading', { name: '26.08 knowledge inventory' })).toBeVisible()
    await page.getByRole('button', { name: 'Evaluation', exact: true }).click()
    await expect(page.locator('.empty strong').filter({ hasText: 'Not run' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'What evaluation checks' })).toBeVisible()
    for (const suite of ['all', 'phase0', 'phase45', 'golden']) await expect(page.locator('.metrics .panel strong').filter({ hasText: new RegExp(`^${suite}$`) })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Run evaluation' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Refresh results' })).toBeEnabled()
    await expect(page.getByRole('button', { name: 'Open Usage & Introduction' })).toBeEnabled()
    await page.getByRole('button', { name: 'Knowledge artifacts' }).click()
    await expect(page.locator('.artifact-choice')).toHaveCount(80)
    await page.locator('.artifact-choice').first().click()
    await expect(page.locator('.preview')).toContainText('sha256:')
    await page.screenshot({ path: join(stageOneEvidenceRoot, 'inventory-without-eval.png'), fullPage: true })
    await page.getByRole('button', { name: 'Usage & Introduction' }).click()
    await expect(page.getByText(mainRoot, { exact: true })).toBeVisible()
    await expect(page.getByText(repoRoot, { exact: true })).toBeVisible()
    await page.screenshot({ path: join(stageOneEvidenceRoot, 'main-root-provenance.png'), fullPage: true })
    await page.getByRole('button', { name: 'Retrieval lab' }).click()
    await expect(page.getByRole('button', { name: 'Replay selected case' })).toBeDisabled()
  } finally {
    await new Promise(resolveClose => emptyServer.close(resolveClose))
    rmSync(isolatedRoot, { recursive: true, force: true })
  }
})
test.afterAll(async () => { await new Promise(resolveClose => server.close(resolveClose)); rmSync(stateRoot, { recursive: true, force: true }) })
test('release inventory previews and reviews an immutable generated artifact', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(baseUrl)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const whiteTheme = page.getByRole('button', { name: 'Switch to white theme' })
  await expect(whiteTheme).toHaveAttribute('aria-pressed', 'false')
  await whiteTheme.click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.getByRole('button', { name: 'Switch to black theme' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), themeKey)).toBe('light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch to black theme' }).click()
  await expect.poll(() => page.evaluate(key => localStorage.getItem(key), themeKey)).toBe('dark')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Switch to white theme' })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('heading', { name: '26.08 knowledge inventory' })).toBeVisible()
  await expect(page.locator('.metric').filter({ hasText: 'Knowledge artifacts' })).toContainText('goldens in evaluation')
  await page.getByRole('button', { name: 'Release inventory' }).click()
  await expect(page.getByRole('searchbox', { name: 'Search feature or artifact' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Needs attention/ })).toHaveAttribute('aria-pressed', 'false')
  const allFilter = page.getByRole('button', { name: 'All 17' })
  const attentionFilter = page.getByRole('button', { name: 'Needs attention 17' })
  await expect(allFilter).toHaveAttribute('aria-pressed', 'true')
  await expect(attentionFilter).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('button', { name: 'Resolved 0' })).toHaveAttribute('aria-pressed', 'false')
  await attentionFilter.click()
  await expect(attentionFilter).toHaveAttribute('aria-pressed', 'true')
  await expect(allFilter).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.operations-summary')).toHaveCount(1)
  await expect(page.locator('.pipeline')).toHaveCount(1)
  await expect(page.getByRole('heading', { name: '26.08 Feature QA Summary' })).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(17)
  const releaseSearch = page.getByRole('searchbox', { name: 'Search feature or artifact' })
  await releaseSearch.fill('BCIN-8194')
  await expect(releaseSearch).toBeFocused()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('.detail h2')).toHaveText('BCIN-8194')
  await releaseSearch.fill('no-such-release-page')
  await expect(page.getByRole('heading', { name: 'No release pages match' })).toBeVisible()
  await page.getByRole('button', { name: 'Reset release filters' }).click()
  await expect(page.locator('tbody tr')).toHaveCount(17)
  await expect(releaseSearch).toHaveValue('')
  await expect(allFilter).toHaveAttribute('aria-pressed', 'true')
  await reviewBcin8194Artifact(page)
})

test('review bundle journeys keep decisions separate from application', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Reviews', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Review bundles' })).toBeVisible()
  await expect(page.locator('.bundle-choice')).toHaveCount(25)
  await page.locator('.bundle-choice').filter({ hasText: 'golden' }).first().click()
  await expect(page.locator('.bundle-detail')).toContainText('leaf-dispositions-incomplete')
  await expect(page.getByRole('button', { name: 'Approve bundle' })).toBeDisabled()
  await page.screenshot({ path: join(stageThreeEvidenceRoot, 'golden-review.png'), fullPage: true })

  await page.locator('.bundle-choice').filter({ hasText: 'domain' }).first().click()
  await expect(page.locator('.bundle-detail')).toContainText('strategy-knowledge')
  await page.getByRole('button', { name: 'Approve bundle' }).click()
  await expect(page.locator('.notice')).toContainText('not applied')
  await page.locator('#review-reason').fill('Refine the security coverage before application.')
  await page.getByRole('button', { name: 'Reject bundle' }).click()
  await expect(page.locator('.notice')).toContainText('rejected')
  await page.getByRole('button', { name: 'Send bundle feedback' }).click()
  await expect(page.locator('.notice')).toContainText('feedback')
  await page.screenshot({ path: join(stageThreeEvidenceRoot, 'knowledge-xf-review.png'), fullPage: true })
})

test('glossary lifecycle and journey are reviewable in the dashboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Glossary', exact: true }).click()
  await page.locator('#glossary-abbreviation').fill('RWD')
  await page.locator('#glossary-expansion').fill('Responsive Web Design')
  await page.locator('#glossary-reason').fill('Company-level abbreviation')
  await page.getByRole('button', { name: 'Preview glossary change' }).click()
  await expect(page.locator('.glossary-preview')).toContainText('pending-apply')
  await page.getByRole('button', { name: 'Save glossary change' }).click()
  await expect(page.locator('.glossary-table')).toContainText('RWD')
  await page.getByRole('button', { name: 'Update RWD' }).click()
  await page.locator('#glossary-expansion').fill('Responsive web design')
  await page.locator('#glossary-reason').fill('Normalize company casing')
  await page.getByRole('button', { name: 'Preview glossary change' }).click()
  await page.getByRole('button', { name: 'Save glossary change' }).click()
  await page.getByRole('button', { name: 'Archive RWD' }).click()
  await page.locator('#glossary-reason').fill('Retired abbreviation')
  await page.getByRole('button', { name: 'Preview glossary change' }).click()
  await page.getByRole('button', { name: 'Save glossary change' }).click()
  await expect(page.locator('.glossary-table').filter({ hasText: 'RWD' })).toContainText('archived')
  await page.screenshot({ path: join(stageThreeEvidenceRoot, 'glossary-lifecycle.png'), fullPage: true })

  await page.getByRole('button', { name: 'Journey', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Governance journey' })).toBeVisible()
  await expect(page.locator('.journey-events')).toContainText('glossary.archived')
  await expect(page.locator('.journey-events')).toContainText('review.approved')
  await page.locator('#journey-type-filter').selectOption('glossary.archived')
  await expect(page.locator('.journey-events article')).toHaveCount(1)
  await page.screenshot({ path: join(stageThreeEvidenceRoot, 'journey-timeline.png'), fullPage: true })
})

test('review bundle stale digest is explicit and non-publishing', async ({ page }) => {
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Reviews', exact: true }).click()
  await page.locator('.bundle-choice').filter({ hasText: 'domain' }).first().click()
  await page.route('**/api/review-bundles/*/decisions', route => route.fulfill({
    status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'Review bundle digest is stale' }),
  }))
  await page.getByRole('button', { name: 'Approve bundle' }).click()
  await expect(page.locator('.error')).toContainText('digest is stale')
})
test('stored light and dark themes survive persistent browser restarts', async () => {
  const profileRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-theme-profile-'))
  let context
  try {
    context = await chromium.launchPersistentContext(profileRoot, { reducedMotion: 'reduce' })
    let profilePage = context.pages()[0]
    await profilePage.goto(baseUrl)
    await profilePage.getByRole('button', { name: 'Switch to white theme' }).click()
    await context.close()
    context = await chromium.launchPersistentContext(profileRoot, { reducedMotion: 'reduce' })
    profilePage = context.pages()[0]
    await profilePage.goto(baseUrl)
    await expect(profilePage.getByRole('button', { name: 'Switch to black theme' })).toHaveAttribute('aria-pressed', 'true')
    await profilePage.getByRole('button', { name: 'Switch to black theme' }).click()
    await context.close()
    context = await chromium.launchPersistentContext(profileRoot, { reducedMotion: 'reduce' })
    profilePage = context.pages()[0]
    await profilePage.goto(baseUrl)
    await expect(profilePage.getByRole('button', { name: 'Switch to white theme' })).toHaveAttribute('aria-pressed', 'false')
  } finally {
    await context?.close().catch(() => {})
    rmSync(profileRoot, { recursive: true, force: true })
  }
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
  await expect(page.locator('.sync-panel')).toContainText('awaiting-review', { timeout: 10_000 })
  const runs = await page.request.get(`${baseUrl}/api/sync-runs`).then(response => response.json())
  expect(runs.runs).toHaveLength(1)
})
test('sync run history shows distinct no-op runs and exact S1-S5 after reload', async ({ page }) => {
  const phaseNames = ['Freeze scope', 'Mirror evidence', 'Convert and diagnose', 'Derive candidates', 'Index and finalize']
  const makeRun = (suffix, latest, writes) => ({
    schema_version: 2, run_id: `cqt-feature-qa-26.08-20260804T000000123Z-${suffix}`,
    source_id: 'cqt-feature-qa', release: '26.08', status: 'awaiting-review', is_latest: latest,
    snapshot_id: 'sha256:same-release-snapshot', counts: { writes, downloads: writes ? 30 : 0 },
    previous_run_id: latest ? 'cqt-feature-qa-26.08-20260804T000000123Z-11111111' : null,
    attempts: [{ attempt_id: `attempt-${suffix}`, mode: 'start', status: 'awaiting-review' }],
    phases: phaseNames.map((phase_name, index) => ({ phase_id: `S${index + 1}`, phase_name, status: 'complete', completed: 17, total: 17 })),
    blockers: [], artifacts: Array.from({ length: 8 }, (_, index) => `golden:${index}`),
  })
  const runs = [makeRun('22222222', true, 0), makeRun('11111111', false, 17)]
  await page.route('**/api/sync-runs**', route => {
    const path = new URL(route.request().url()).pathname
    const body = path === '/api/sync-runs' ? { runs } : runs.find(run => path.endsWith(run.run_id))
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Sync runs' }).click()
  await expect(page.locator('.run-card')).toHaveCount(2)
  await expect(page.locator('.sync-detail')).toContainText('writes 0')
  await expect(page.locator('.sync-detail')).toContainText('Generated artifacts8')
  for (let index = 0; index < phaseNames.length; index += 1) {
    await expect(page.locator('.sync-timeline')).toContainText(`S${index + 1} · ${phaseNames[index]}`)
  }
  await page.screenshot({ path: join(stageTwoEvidenceRoot, 'sync-s1-s5.png'), fullPage: true })
  await page.screenshot({ path: join(stageTwoEvidenceRoot, 'repeated-sync-runs.png'), fullPage: true })
  await page.reload()
  await page.getByRole('button', { name: 'Sync runs' }).click()
  await expect(page.locator('.run-card').first()).toContainText('latest')
})
test('partial XMind sync keeps S4-S5 visible with recovery guidance', async ({ page }) => {
  const run = {
    schema_version: 2, run_id: 'cqt-feature-qa-26.08-20260804T000000123Z-bbbbbbbb',
    source_id: 'cqt-feature-qa', release: '26.08', status: 'partial', is_latest: true,
    phases: ['Freeze scope', 'Mirror evidence', 'Convert and diagnose', 'Derive candidates', 'Index and finalize']
      .map((phase_name, index) => ({ phase_id: `S${index + 1}`, phase_name, status: 'complete', completed: index < 2 ? 17 : 16, total: 17 })),
    attempts: [{ attempt_id: 'partial-a001', mode: 'start', status: 'partial' }],
    blockers: [{ page_id: 'BCIN-BROKEN', reason: 'XMind archive could not be unzipped; golden candidate blocked' }],
    artifacts: Array.from({ length: 7 }, (_, index) => `artifact-${index}`), counts: { writes: 16, downloads: 29 },
  }
  await page.route('**/api/sync-runs**', route => {
    const path = new URL(route.request().url()).pathname
    const body = path === '/api/sync-runs' ? { runs: [run] } : run
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Sync runs' }).click()
  await expect(page.locator('.sync-timeline')).toContainText('S4 · Derive candidates')
  await expect(page.locator('.sync-timeline')).toContainText('S5 · Index and finalize')
  await expect(page.locator('.sync-detail')).toContainText('golden candidate blocked')
  await expect(page.locator('.sync-detail')).toContainText('doctor → repair or digest-bound waiver → retry')
  await page.screenshot({ path: join(stageTwoEvidenceRoot, 'xmind-partial-run.png'), fullPage: true })
})
test('regenerated XMind pilot scope and hierarchy glossary preview are visible', async ({ page }) => {
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Release inventory' }).click()
  await expect(page.locator('tbody .badge').filter({ hasText: /^candidate$/ })).toHaveCount(8)
  await expect(page.locator('tbody .badge').filter({ hasText: /^skipped:no-xmind-source$/ })).toHaveCount(9)
  await page.screenshot({ path: join(stageTwoEvidenceRoot, 'xmind-pilot-scope.png'), fullPage: true })
  await page.getByRole('button', { name: 'Knowledge artifacts' }).click()
  await page.getByRole('searchbox', { name: 'Search' }).fill('golden:BCFR-4963:source-hierarchy.json')
  await page.locator('.artifact-choice').click()
  await page.getByRole('button', { name: 'Raw labels' }).click()
  await expect(page.locator('.hierarchy-tree')).toContainText('DDA+Dynamic+Load Page on Demand.xmind')
  await page.getByRole('button', { name: 'Expanded labels' }).click()
  await expect(page.locator('.hierarchy-tree')).toContainText('DDA (Direct Data Access)+Dynamic+Load Page on Demand.xmind')
  await page.locator('.preview').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(stageTwoEvidenceRoot, 'hierarchy-glossary-preview.png') })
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
  expect(previewResults).toHaveLength(188)
  expect(previewResults.filter(result => result.status !== 200)).toEqual([])
  await page.getByRole('button', { name: 'Knowledge artifacts' }).click()
  await expect(page.getByText('Select an artifact to preview its immutable content and digest.', { exact: true })).toBeVisible()
  const selectedArtifact = page.locator('.artifact-choice').first()
  await selectedArtifact.click()
  await expect(selectedArtifact).toHaveClass(/\bselected\b/)
  await expect(selectedArtifact).toHaveAttribute('aria-pressed', 'true')
  await expect(selectedArtifact).toBeVisible()
  const selectedId = await selectedArtifact.getAttribute('data-id')
  await page.route('**/api/artifacts/*/preview', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Preview fixture failed' }) }))
  await page.locator('.artifact-choice').nth(1).click()
  await expect(page.locator('.error')).toHaveText('Preview fixture failed')
  await expect(page.locator('.artifact-choice')).toHaveCount(80)
  await expect(page.locator(`.artifact-choice[data-id="${selectedId}"]`)).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Evaluation', exact: true }).click()
  await expect(page.getByText('Select an evaluation run.', { exact: true })).toBeVisible()
  await expect(page.locator('.eval-runs')).toContainText('legacy-v1/non-xmind-policy')
  await page.locator('.run-card').filter({ hasText: 'all' }).first().click()
  await expect(page.locator('.eval-artifacts button')).toHaveCount(4)
  await page.locator('.eval-artifacts button').filter({ hasText: 'html' }).click()
  await expect(page.locator('.detail pre')).toContainText('<!doctype html>')
  await expect(page.locator('.case-list button')).toHaveCount(33)
  await page.locator('.case-list button').filter({ hasText: 'P0-document-object' }).click()
  await expect(page.locator('.detail')).toContainText('knowledge:dashboard')
  await page.screenshot({ path: join(stageFourEvidenceRoot, 'imported-evaluation.png'), fullPage: true })
  await page.getByRole('button', { name: 'Retrieval lab' }).click()
  await page.getByRole('button', { name: 'Replay selected case' }).click()
  await expect(page.locator('main')).toContainText('digest matched')
  await expect(page.locator('main code')).toHaveText(/^[a-f0-9]{64}$/)
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-retrieval-feedback.png'), fullPage: true })
  await page.getByRole('button', { name: 'Evaluation', exact: true }).click()
  await page.route('**/api/eval-runs', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ state: 'not-run', runs: [], diagnostics: [] }) }))
  await page.getByRole('button', { name: 'Refresh results' }).click()
  await expect(page.locator('.empty strong').filter({ hasText: 'Not run' })).toBeVisible()
  await expect(page.locator('.detail')).toHaveCount(0)
})
test('offline evaluation starts in the dashboard, reconnects after reload, and refreshes results', async ({ page }) => {
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Evaluation', exact: true }).click()
  await page.getByLabel('Evaluation suite').selectOption('all')
  await page.getByRole('button', { name: 'Run evaluation' }).click()
  await expect(page.locator('.evaluation-job')).toContainText(/queued|running/)
  const runId = await page.locator('.evaluation-job code').textContent()
  await page.reload()
  await page.getByRole('button', { name: 'Evaluation', exact: true }).click()
  await expect(page.locator('.evaluation-job code')).toHaveText(runId)
  await expect(page.locator('.evaluation-job')).toContainText('completed', { timeout: 10_000 })
  await expect(page.locator('.eval-runs .run-card').filter({ hasText: runId })).toBeVisible()
  await page.locator('.eval-runs .run-card').filter({ hasText: runId }).click()
  await expect(page.locator('.case-list button')).toHaveCount(1)
  await expect(page.locator('.evaluation-job')).toContainText('network 0')
  await page.screenshot({ path: join(stageFourEvidenceRoot, 'new-evaluation.png'), fullPage: true })
})
test('hierarchy-compatible golden cases link their three comparison artifacts', async ({ page }) => {
  await page.goto(baseUrl)
  await page.getByRole('button', { name: 'Evaluation', exact: true }).click()
  await page.locator('.eval-runs .run-card').filter({ hasText: '33/33 cases' }).first().click()
  await page.locator('.case-list button').filter({ hasText: 'BCFR-4963' }).click()
  await expect(page.locator('.detail')).toContainText('Hierarchy metrics')
  await expect(page.locator('.detail')).toContainText('Hierarchy compatible')
  await expect(page.getByRole('button', { name: 'Source tree' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Coverage obligations' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reference plan' })).toBeVisible()
  await page.getByRole('button', { name: 'Source tree' }).click()
  await expect(page.getByRole('heading', { name: 'Knowledge artifacts' })).toBeVisible()
  await expect(page.locator('.hierarchy-tree')).toContainText('DDA (Direct Data Access)')
})
for (const [status, expectedRetry, expectedResume, recoveryAction] of [
  ['partial', 1, 0, 'Retry failed'], ['failed', 1, 1, 'Resume'], ['interrupted', 0, 1, 'Resume'],
]) test(`${status} sync exposes recovery controls and restores queued progress`, async ({ page }) => {
  const posts = []
  await routeSyncFixture(page, status, posts)
  await page.goto(baseUrl)
  await expect(page.getByRole('button', { name: 'Retry failed' })).toHaveCount(expectedRetry)
  await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(expectedResume)
  await page.getByRole('button', { name: recoveryAction }).click()
  const expectedEndpoint = recoveryAction === 'Resume' ? `/api/sync-runs/fixture-${status}/resume` : `/api/sync-runs/fixture-${status}/retry-failed`
  await expect.poll(() => posts).toContain(expectedEndpoint)
  await expect(page.locator('.sync-panel')).toContainText('queued recovery')
  await expect(page.locator('.sync-panel progress')).toHaveAttribute('value', '41')
  await expect(page.getByRole('button', { name: 'Syncing…' })).toBeDisabled()
})
test('overview and narrow release layout keep controls and feedback metadata usable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(baseUrl)
  await expect(page.getByRole('heading', { name: '26.08 knowledge inventory' })).toBeVisible()
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-overview-1440.png'), fullPage: true })
  await page.setViewportSize({ width: 768, height: 1000 })
  await page.getByRole('button', { name: 'Release inventory' }).click()
  await expect(page.getByRole('button', { name: /Sync 26.08/ })).toBeVisible()
  await expect(page.locator('.detail')).toBeVisible()
  await assertNarrowFeedbackLayout(page)
  await page.screenshot({ path: join(evidenceRoot, 'dashboard-narrow-768.png'), fullPage: true })
})
