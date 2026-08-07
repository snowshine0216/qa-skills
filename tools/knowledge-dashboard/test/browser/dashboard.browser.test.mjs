import { chromium, expect, test } from '@playwright/test'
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

const assertModalFocusWrap = async (page, dialog) => {
  const focusable = dialog.locator('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
  const first = focusable.first()
  const last = focusable.last()
  await last.focus()
  await page.keyboard.press('Tab')
  await expect(first).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(last).toBeFocused()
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
    await expect(page.locator('.evaluation-suite-card')).toHaveCount(3)
    await expect(page.locator('.evaluation-history')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add evaluation case' })).toBeEnabled()
  } finally {
    await closeServer(isolated)
    rmSync(isolatedRoot, { recursive: true, force: true })
  }
})

test('explicit themes and the six current destinations survive reload', async ({ page }) => {
  await openDashboard(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  for (const destination of ['Inventory', 'Sync', 'Evaluations', 'Golden Plans', 'Retrieval lab', 'Activity']) {
    await page.getByRole('button', { name: destination, exact: true }).click()
    await expect(page.locator('.nav [aria-current="page"]')).toHaveText(destination)
  }
})

test('retrieval feedback persists a selected-result snapshot without changing result order', async ({ page }) => {
  await openDashboard(page)
  await page.getByRole('button', { name: 'Retrieval lab', exact: true }).click()
  await page.getByRole('textbox', { name: 'Ask the knowledge inventory' }).fill('session timeout handling')
  const retrieved = page.waitForResponse(response => response.url().endsWith('/api/retrieval-lab') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  const retrieval = await (await retrieved).json()
  await expect(page.locator('.retrieval-result')).toHaveCount(retrieval.results.length)
  await expect(page.locator('.retrieval-result').first()).toContainText(retrieval.results[0].title)
  const before = await page.locator('.retrieval-result').evaluateAll(rows => rows.map(row => row.dataset.resultId))
  await expect(page.getByRole('heading', { name: 'Feedback in context' })).toBeVisible()
  await expect(page.locator('#retrieval-feedback-filter')).toHaveValue('current-query')
  await page.locator('.retrieval-result').first().getByRole('button', { name: 'Give feedback' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Required feedback' }).fill('Prefer the recovery guidance first.')
  const submitted = page.waitForRequest(request => request.url().endsWith('/api/retrieval-feedback') && request.method() === 'POST')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  const payload = JSON.parse((await submitted).postData())
  expect(payload).toMatchObject({ query: 'session timeout handling', limit: 5, rank: 1, result_id: retrieval.results[0].artifact_id, result_digest: retrieval.results[0].digest, reviewer: 'local-operator', note: 'Prefer the recovery guidance first.' })
  expect(payload.request_id).toMatch(/^[0-9a-f-]{36}$/i)
  await expect(page.getByRole('status')).toContainText('Feedback saved')
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.retrieval-result').evaluateAll(rows => rows.map(row => row.dataset.resultId))).resolves.toEqual(before)
  const entry = page.locator('.retrieval-feedback-entry').filter({ hasText: 'Prefer the recovery guidance first.' })
  await expect(entry).toBeVisible()
  await entry.getByRole('button', { name: 'Show snapshot' }).click()
  for (const value of ['Rank', 'Score', retrieval.results[0].title, retrieval.results[0].path, 'Artifact ID', retrieval.results[0].artifact_id, retrieval.results[0].digest, 'Excerpt', String(retrieval.results[0].content).slice(0, 240), 'Match explanation']) await expect(entry).toContainText(value)
  await page.reload()
  await page.getByRole('button', { name: 'Retrieval lab', exact: true }).click()
  await page.locator('#retrieval-feedback-filter').selectOption('all')
  await expect(page.locator('.retrieval-feedback-entry').filter({ hasText: 'Prefer the recovery guidance first.' })).toBeVisible()
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  await expect(page.locator('.activity-event').filter({ hasText: 'Prefer the recovery guidance first.' })).toHaveCount(1)
})

test('retrieval feedback retains note and focus for validation and stale-result responses', async ({ page }) => {
  await openDashboard(page)
  await page.getByRole('button', { name: 'Retrieval lab', exact: true }).click()
  await page.getByRole('textbox', { name: 'Ask the knowledge inventory' }).fill('session timeout handling')
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  await expect(page.locator('.retrieval-result')).toHaveCount(5)
  for (const status of [400, 409]) {
    await page.locator('.retrieval-result').first().getByRole('button', { name: 'Give feedback' }).click()
    const dialog = page.getByRole('dialog')
    const note = dialog.getByRole('textbox', { name: 'Required feedback' })
    const text = `Keep this note after ${status}.`
    await note.fill(text)
    await page.route('**/api/retrieval-feedback', route => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code: status === 400 ? 'INVALID_RETRIEVAL_FEEDBACK' : 'RETRIEVAL_RESULT_STALE', message: `Injected ${status}` } }) }))
    await dialog.getByRole('button', { name: 'Submit feedback' }).click()
    await expect(note).toHaveValue(text)
    await expect(note).toBeFocused()
    await expect(dialog.getByRole('alert')).toContainText(`Injected ${status}`)
    await page.unroute('**/api/retrieval-feedback')
    await dialog.getByRole('button', { name: 'Close' }).click()
  }
})

test('Golden Plans lists every manifest case and keeps skipped sources non-selectable', async ({ page }) => {
  await openDashboard(page)
  const catalog = await page.request.get(`${baseUrl}/api/golden-plans`).then(response => response.json())
  await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Golden Plans', exact: true })).toBeVisible()
  await expect(page.getByText('BACKTEST REFERENCE LIBRARY', { exact: true })).toBeVisible()
  await expect(page.getByText('Human-curated reference plans used to compare a generated backtest QA plan—not retrieval evaluation cases.', { exact: true })).toBeVisible()
  await expect(page.locator('.golden-plan-row')).toHaveCount(catalog.cases.length)
  await expect(page.locator('.golden-skip-row')).toHaveCount(catalog.skips.length)
  await expect(page.locator('.golden-skip-row button')).toHaveCount(0)
  for (const skipped of catalog.skips) {
    const row = page.locator('.golden-skip-row').filter({ hasText: skipped.case_id })
    await expect(row).toContainText(skipped.page_id)
    await expect(row).toContainText(skipped.skip_reason)
  }
})

test('Golden Plans keeps the mobile catalog affordance aligned with source shape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDashboard(page)
  await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()

  const geometry = await page.locator('.golden-plan-row').first().evaluate(row => {
    const arrow = row.lastElementChild.getBoundingClientRect()
    const bounds = row.getBoundingClientRect()
    return { arrowRight: arrow.right, rowRight: bounds.right, arrowTop: arrow.top, rowTop: bounds.top, rowBottom: bounds.bottom }
  })

  expect(geometry.arrowRight).toBeGreaterThanOrEqual(geometry.rowRight - 24)
  expect(geometry.arrowTop).toBeGreaterThanOrEqual(geometry.rowTop)
  expect(geometry.arrowTop).toBeLessThan(geometry.rowBottom)
})

test('Golden Plan detail exposes expanded components and restores focus through its exact viewer', async ({ page }) => {
  await openDashboard(page)
  await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()
  const row = page.locator('.golden-plan-row').first()
  const caseId = await row.getAttribute('data-case-id')
  const exactRequest = page.waitForRequest(request => request.url().includes('/api/references/'))
  await row.click()

  let dialog = page.getByRole('dialog', { name: new RegExp(caseId) })
  await expect(page.getByRole('button', { name: 'Close Golden Plan details' })).toBeFocused()
  await expect(dialog.getByText('Backtest comparison result', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Compare backtest plan' })).toBeDisabled()
  await expect(dialog.locator('details')).toHaveCount(7)
  await expect(dialog.locator('details:not([open])')).toHaveCount(0)
  await expect(dialog.locator('.golden-origin')).toContainText('Source snapshot')
  await expect(dialog.locator('.golden-origin')).not.toContainText('undefined')

  const exact = dialog.getByRole('button', { name: 'Open exact component case.json' })
  await exact.click()
  expect(new URL((await exactRequest).url()).searchParams.get('length')).toBe('524288')
  const exactDialog = page.getByRole('dialog').last()
  await expect(exactDialog).toContainText('EXACT GOLDEN PLAN COMPONENT')
  await expect(exactDialog).toContainText('Bounded to 524288 bytes · Complete')
  await expect(exactDialog.locator('.reference-content')).toHaveAttribute('tabindex', '0')
  await expect(exactDialog.locator('.reference-content')).toHaveAttribute('aria-label', /case\.json content · Complete/)
  await page.keyboard.press('Escape')
  dialog = page.getByRole('dialog', { name: new RegExp(caseId) })
  await expect(dialog.getByRole('button', { name: 'Open exact component case.json' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(row).toBeFocused()
})

test('Golden Plan detail owns only the latest pending case request', async ({ page }) => {
  await openDashboard(page)
  await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()
  const rows = page.locator('.golden-plan-row')
  const caseIds = await Promise.all([0, 1].map(index => rows.nth(index).getAttribute('data-case-id')))
  const details = await Promise.all(caseIds.map(caseId => page.request
    .get(`${baseUrl}/api/golden-plans/${encodeURIComponent(caseId)}`)
    .then(response => response.json())))
  const settleUi = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const pending = new Map()
  await page.route('**/api/golden-plans/*', async route => {
    const caseId = decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1))
    await new Promise(resolve => pending.set(caseId, async () => {
      pending.delete(caseId)
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify(details[caseIds.indexOf(caseId)]) })
      resolve()
    }))
  })

  await rows.nth(0).click()
  await expect.poll(() => pending.has(caseIds[0])).toBe(true)
  await rows.nth(1).click()
  await expect.poll(() => pending.has(caseIds[1])).toBe(true)
  await pending.get(caseIds[1])()
  await expect(page.getByRole('dialog', { name: new RegExp(caseIds[1]) })).toBeVisible()
  await pending.get(caseIds[0])()
  await settleUi()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(page.getByRole('dialog', { name: new RegExp(caseIds[1]) })).toBeVisible()
  await page.getByRole('button', { name: 'Close Golden Plan details' }).click()

  await rows.nth(0).click()
  await expect.poll(() => pending.has(caseIds[0])).toBe(true)
  await rows.nth(1).click()
  await expect.poll(() => pending.has(caseIds[1])).toBe(true)
  await pending.get(caseIds[1])()
  await expect(page.getByRole('dialog', { name: new RegExp(caseIds[1]) })).toBeVisible()
  await page.getByRole('button', { name: 'Close Golden Plan details' }).click()
  await pending.get(caseIds[0])()
  await settleUi()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await rows.nth(0).click()
  await expect.poll(() => pending.has(caseIds[0])).toBe(true)
  await page.getByRole('button', { name: 'Inventory', exact: true }).click()
  await pending.get(caseIds[0])()
  await settleUi()
  await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('exact Golden component response remains owned by its parent case', async ({ page }) => {
  await openDashboard(page)
  await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()
  const rows = page.locator('.golden-plan-row')
  const caseIds = await Promise.all([0, 1].map(index => rows.nth(index).getAttribute('data-case-id')))
  const openCase = async index => {
    await rows.nth(index).click()
    const dialog = page.getByRole('dialog', { name: new RegExp(caseIds[index]) })
    await expect(dialog).toBeVisible()
    return dialog
  }
  let parent = await openCase(0)
  const exactId = await parent.getByRole('button', { name: 'Open exact component case.json' }).getAttribute('data-id')
  const exactBody = await page.request
    .get(`${baseUrl}/api/references/${encodeURIComponent(exactId)}?offset=0&length=${512 * 1024}`)
    .then(response => response.json())
  const pending = []
  const settleUi = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.route('**/api/references/*', async route => {
    await new Promise(resolve => pending.push({ route, resolve }))
  })
  const beginExact = async () => {
    await parent.getByRole('button', { name: 'Open exact component case.json' }).click()
    await expect.poll(() => pending.length).toBe(1)
  }
  const settleExact = async ({ status = 200, body = exactBody } = {}) => {
    const request = pending.shift()
    await request.route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    request.resolve()
    await settleUi()
  }

  await beginExact()
  await page.getByRole('button', { name: 'Close Golden Plan details' }).click()
  let current = await openCase(1)
  await settleExact()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(current).toBeVisible()
  await expect(page.getByText('EXACT GOLDEN PLAN COMPONENT', { exact: true })).toHaveCount(0)
  await expect(page.locator('.app-content .error')).toHaveCount(0)

  await page.getByRole('button', { name: 'Close Golden Plan details' }).click()
  parent = await openCase(0)
  await beginExact()
  await page.getByRole('button', { name: 'Close Golden Plan details' }).click()
  current = await openCase(1)
  await settleExact({ status: 500, body: { error: 'stale exact failure' } })
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(current).toBeVisible()
  await expect(page.locator('.app-content .error')).toHaveCount(0)
})

test('Golden Plan detail keeps partial component failures isolated', async ({ page }) => {
  const component = (name, overrides = {}) => ({
    state: 'available', name, media_type: name.endsWith('.md') ? 'text/markdown' : 'application/json',
    digest: `sha256:${'a'.repeat(64)}`, total_bytes: 2, content: name.endsWith('.md') ? '# Reference' : '{}',
    truncated: false, parse: name.endsWith('.md') ? { status: 'not-applicable' } : { status: 'valid' },
    reference_id: `ref:${name}`, ...overrides,
  })
  const detail = {
    case: { case_id: 'GOLD-PARTIAL', path: 'candidates/GOLD-PARTIAL', status: 'candidate', source_kind: 'xmindmark' },
    origin: { manifest_path: null, source_kind: null, source_snapshot_id: null, page_id: null, jira_keys: [], attachments: [] },
    purpose: { used_for: 'server copy', not_used_for: 'server copy' },
    components: [
      component('case.json'),
      component('source-manifest.json', { parse: { status: 'invalid', error: 'fixture invalid JSON' } }),
      component('source-hierarchy.json', {
        state: 'missing', digest: null, total_bytes: null, content: null, reference_id: null,
        parse: { status: 'unavailable', reason: 'missing' }, error: 'fixture missing',
      }),
      component('coverage-obligations.json', {
        state: 'truncated', content: '{"partial":', truncated: true, total_bytes: 900000,
        parse: { status: 'unavailable', reason: 'truncated' },
      }),
      component('glossary-expansions.json'), component('adjudication.json'), component('reference-plan.md'),
    ],
  }
  await page.route('**/api/golden-plans', route => route.fulfill({
    contentType: 'application/json', body: JSON.stringify({ cases: [detail.case], skips: [], comparison: { state: 'unavailable' } }),
  }))
  await page.route('**/api/golden-plans/GOLD-PARTIAL', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(detail) }))
  await openDashboard(page)
  await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()
  await page.locator('.golden-plan-row').click()

  const dialog = page.getByRole('dialog', { name: /GOLD-PARTIAL/ })
  await expect(dialog.locator('details')).toHaveCount(7)
  await expect(dialog.locator('details:not([open])')).toHaveCount(0)
  await expect(dialog).toContainText('Malformed JSON preview')
  await expect(dialog).toContainText('Component missing')
  await expect(dialog).toContainText('Preview truncated')
  await expect(dialog).toContainText('Unavailable')
})

test('Golden Plans and its detail avoid narrow horizontal overflow in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDashboard(page)
  for (const theme of ['dark', 'light']) {
    const current = await page.locator('html').getAttribute('data-theme')
    if (current !== theme) await page.locator('.theme-toggle').click()
    await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    await page.locator('.golden-plan-row').first().click()
    const dialog = page.getByRole('dialog')
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')
  }
})

test('Golden Plans and detail avoid horizontal overflow at 1440 by 1000', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await openDashboard(page)
  await page.getByRole('button', { name: 'Golden Plans', exact: true }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.locator('.golden-plan-row').first().click()
  const dialog = page.getByRole('dialog')
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
})

test('stored themes survive persistent Chromium profile restarts', async () => {
  const profileRoot = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-theme-profile-'))
  let context
  try {
    context = await chromium.launchPersistentContext(profileRoot, { reducedMotion: 'reduce' })
    let profilePage = context.pages()[0]
    await profilePage.goto(baseUrl)
    await profilePage.getByRole('button', { name: 'Switch to light theme' }).click()
    await context.close()

    context = await chromium.launchPersistentContext(profileRoot, { reducedMotion: 'reduce' })
    profilePage = context.pages()[0]
    await profilePage.goto(baseUrl)
    await expect(profilePage.locator('html')).toHaveAttribute('data-theme', 'light')
    await profilePage.getByRole('button', { name: 'Switch to dark theme' }).click()
    await context.close()

    context = await chromium.launchPersistentContext(profileRoot, { reducedMotion: 'reduce' })
    profilePage = context.pages()[0]
    await profilePage.goto(baseUrl)
    await expect(profilePage.locator('html')).toHaveAttribute('data-theme', 'dark')
  } finally {
    await context?.close().catch(() => {})
    rmSync(profileRoot, { recursive: true, force: true })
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

test('artifact feedback keeps one request intent and note across failure and retry', async ({ page }) => {
  const requests = []
  await page.route('**/api/feedback', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    requests.push(route.request().postDataJSON())
    if (requests.length === 1) return route.fulfill({
      status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary feedback outage' }),
    })
    return route.continue()
  })
  await openDashboard(page)
  const row = page.locator('.inventory-row').filter({ hasText: 'session-timeout-handling' }).first()
  const status = await row.locator('.badge').textContent()
  await row.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  const note = dialog.getByRole('textbox', { name: 'Required feedback' })
  await note.fill('Retry the same exact feedback intent.')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Temporary feedback outage')
  await expect(note).toHaveValue('Retry the same exact feedback intent.')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(dialog.getByRole('status')).toContainText(`Artifact status remains ${status}`)
  expect(requests).toHaveLength(2)
  expect(requests[1].request_id).toBe(requests[0].request_id)
  expect(requests[1].note).toBe(requests[0].note)
  await page.keyboard.press('Escape')
  await expect(row.locator('.badge')).toHaveText(status)
})

test('artifact feedback mints a new request after an attempted note changes', async ({ page }) => {
  const requests = []
  await page.route('**/api/feedback', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    requests.push(route.request().postDataJSON())
    if (requests.length === 1) return route.fulfill({
      status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Ambiguous feedback response' }),
    })
    return route.continue()
  })
  await openDashboard(page)
  const row = page.locator('.inventory-row').filter({ hasText: 'session-timeout-handling' }).first()
  const status = await row.locator('.badge').textContent()
  await row.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  const note = dialog.getByRole('textbox', { name: 'Required feedback' })
  await note.fill('Original attempted note.')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Ambiguous feedback response')
  await note.fill('Edited after the ambiguous response.')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(dialog.getByRole('status')).toContainText(`Artifact status remains ${status}`)
  expect(requests.map(request => request.note)).toEqual(['Original attempted note.', 'Edited after the ambiguous response.'])
  expect(requests[1].request_id).not.toBe(requests[0].request_id)
  await page.keyboard.press('Escape')
  await expect(row.locator('.badge')).toHaveText(status)
})

test('artifact feedback keeps a newer edit when an older request completes', async ({ page }) => {
  let releaseResponse
  let observeRequest
  const responseGate = new Promise(resolveResponse => { releaseResponse = resolveResponse })
  const requestSeen = new Promise(resolveRequest => { observeRequest = resolveRequest })
  await page.route('**/api/feedback', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    observeRequest(route.request().postDataJSON())
    await responseGate
    return route.continue()
  })
  await openDashboard(page)
  await page.locator('.inventory-row').filter({ hasText: 'session-timeout-handling' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  const note = dialog.getByRole('textbox', { name: 'Required feedback' })
  await note.fill('Original pending feedback.')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  const submitted = await requestSeen

  await note.fill('Newer feedback intent while pending.')
  const response = page.waitForResponse(value => value.url().endsWith('/api/feedback') && value.request().method() === 'POST')
  releaseResponse()
  await response

  await expect(note).toHaveValue('Newer feedback intent while pending.')
  await expect(note).toBeFocused()
  expect(submitted.note).toBe('Original pending feedback.')
})

test('artifact feedback completion survives closing its modal', async ({ page }) => {
  let releaseResponse
  let observeRequest
  const responseGate = new Promise(resolveResponse => { releaseResponse = resolveResponse })
  const requestSeen = new Promise(resolveRequest => { observeRequest = resolveRequest })
  await page.route('**/api/feedback', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    observeRequest(route.request().postDataJSON())
    await responseGate
    return route.continue()
  })
  await openDashboard(page)
  await page.locator('.inventory-row').filter({ hasText: 'session-timeout-handling' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  await dialog.getByRole('textbox', { name: 'Required feedback' }).fill('Persist after modal close.')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  const submitted = await requestSeen
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  const response = page.waitForResponse(value => value.url().endsWith('/api/feedback') && value.request().method() === 'POST')
  releaseResponse()
  await response

  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.notice')).toContainText('Feedback recorded')
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  const persisted = page.locator('.activity-event').filter({ hasText: `Feedback recorded for ${submitted.artifact_id}` })
    .filter({ hasText: 'Persist after modal close.' })
  await expect(persisted).toHaveCount(1)
})

test('artifact feedback completion does not patch a subsequently opened artifact', async ({ page }) => {
  let releaseResponse
  let observeRequest
  const responseGate = new Promise(resolveResponse => { releaseResponse = resolveResponse })
  const requestSeen = new Promise(resolveRequest => { observeRequest = resolveRequest })
  await page.route('**/api/feedback', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    observeRequest(route.request().postDataJSON())
    await responseGate
    return route.continue()
  })
  await openDashboard(page)
  await page.locator('.inventory-row').filter({ hasText: 'session-timeout-handling' }).first().click()
  let dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  await dialog.getByRole('textbox', { name: 'Required feedback' }).fill('Persist after artifact switch.')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  await requestSeen
  await page.keyboard.press('Escape')

  const otherId = 'live:cross_functional/xf_error_dialog_dismiss_must_clear_inflight_loading_state.md'
  await page.getByRole('searchbox', { name: 'Search inventory' }).fill(otherId)
  await page.locator('.inventory-row').filter({ hasText: otherId }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(otherId)
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  const otherNote = dialog.getByRole('textbox', { name: 'Required feedback' })
  await otherNote.fill('Keep this newer artifact draft.')

  const response = page.waitForResponse(value => value.url().endsWith('/api/feedback') && value.request().method() === 'POST')
  releaseResponse()
  await response

  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(otherId)
  await expect(otherNote).toHaveValue('Keep this newer artifact draft.')
  await expect(dialog.getByRole('status')).toHaveCount(0)
  await expect(page.locator('.notice')).toContainText('Feedback recorded')
})

test('successful dashboard operation clears its prior visible failure', async ({ page }) => {
  await openDashboard(page)
  let attempts = 0
  await page.route('**/api/sync-scan', route => {
    attempts += 1
    if (attempts === 1) return route.fulfill({
      status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary scan outage' }),
    })
    return route.continue()
  })
  await page.getByRole('button', { name: 'Sync', exact: true }).click()
  await page.getByRole('button', { name: 'Scan again' }).click()
  await expect(page.locator('.error')).toContainText('Temporary scan outage')
  await page.getByRole('button', { name: 'Scan again' }).click()
  await expect(page.locator('.error')).toHaveCount(0)
  await expect(page.locator('.notice')).toContainText('Scanned')
})

test('unrelated successful operation preserves the current owned failure', async ({ page }) => {
  await openDashboard(page)
  let attempts = 0
  await page.route('**/api/sync-scan', route => {
    attempts += 1
    if (attempts === 1) return route.fulfill({
      status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Owned scan failure' }),
    })
    return route.continue()
  })
  await page.getByRole('button', { name: 'Sync', exact: true }).click()
  await page.getByRole('button', { name: 'Scan again' }).click()
  await expect(page.locator('.error')).toContainText('Owned scan failure')

  await page.getByRole('button', { name: 'Retrieval lab', exact: true }).click()
  await page.getByRole('textbox', { name: 'Ask the knowledge inventory' }).fill('recoverable error retry')
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  await expect(page.locator('.retrieval-result')).toHaveCount(5)
  await expect(page.locator('.error')).toContainText('Owned scan failure')

  await page.getByRole('button', { name: 'Sync', exact: true }).click()
  await page.getByRole('button', { name: 'Scan again' }).click()
  await expect(page.locator('.error')).toHaveCount(0)
})

test('older retrieval completion preserves a newer owned failure', async ({ page }) => {
  let releaseRetrieval
  let observeRetrieval
  const retrievalGate = new Promise(resolveRetrieval => { releaseRetrieval = resolveRetrieval })
  const retrievalSeen = new Promise(resolveRequest => { observeRetrieval = resolveRequest })
  await page.route('**/api/retrieval-lab', async route => {
    observeRetrieval()
    await retrievalGate
    return route.continue()
  })
  await openDashboard(page)
  await page.route('**/api/sync-scan', route => route.fulfill({
    status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Newer owned scan failure' }),
  }))
  await page.getByRole('button', { name: 'Retrieval lab', exact: true }).click()
  await page.getByRole('textbox', { name: 'Ask the knowledge inventory' }).fill('recoverable error retry')
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  await retrievalSeen

  await page.getByRole('button', { name: 'Sync', exact: true }).click()
  await page.getByRole('button', { name: 'Scan again' }).click()
  await expect(page.locator('.error')).toContainText('Newer owned scan failure')

  const response = page.waitForResponse(value => value.url().endsWith('/api/retrieval-lab'))
  releaseRetrieval()
  await response
  await expect(page.locator('.error')).toContainText('Newer owned scan failure')
})

test('artifact modal keeps live focus ownership across every redraw and nested return', async ({ page }) => {
  await openDashboard(page)
  const inventory = await page.request.get(`${baseUrl}/api/artifacts`).then(response => response.json())
  const previews = await Promise.all(inventory.artifacts.filter(item => item.status === 'needs-review').map(item => (
    page.request.get(`${baseUrl}/api/artifacts/${encodeURIComponent(item.artifact_id)}/preview`).then(response => response.json())
  )))
  const governable = previews.find(item => item.review?.governable && item.references?.length)
  expect(governable).toBeTruthy()
  await page.locator('.inventory-row').filter({ hasText: governable.title }).click()
  let dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  await assertModalFocusWrap(page, dialog)

  const feedback = dialog.getByRole('textbox', { name: 'Required feedback' })
  await feedback.fill('Check the live dialog after input redraw.')
  dialog = page.getByRole('dialog')
  await assertModalFocusWrap(page, dialog)

  await dialog.getByRole('textbox', { name: 'Required feedback' }).fill('')
  await dialog.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(dialog.getByRole('alert')).toContainText('required')
  await assertModalFocusWrap(page, dialog)

  await dialog.getByRole('button', { name: 'Request changes' }).click()
  await dialog.getByRole('textbox', { name: 'Required change request' }).fill('Keep the invariant explicit.')
  await dialog.getByRole('button', { name: 'Submit request' }).click()
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Retract request' })).toBeVisible()
  await assertModalFocusWrap(page, dialog)

  await dialog.getByRole('tab', { name: 'Lineage' }).click()
  await dialog.getByRole('button', { name: /Open exact reference/ }).click()
  await expect(page.getByRole('dialog')).toContainText('EXACT REPOSITORY REFERENCE')
  await page.keyboard.press('Escape')
  dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab', { name: 'Lineage' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /Open exact reference/ })).toBeFocused()
  await assertModalFocusWrap(page, dialog)
})

test('every inventory artifact previews successfully with explicit capabilities', async ({ request }) => {
  const inventory = await request.get(`${baseUrl}/api/artifacts`).then(response => response.json())
  expect(inventory.artifacts.length).toBeGreaterThan(50)
  expect(inventory.artifacts.every(item => item.feedback_allowed === true)).toBe(true)
  for (const artifact of inventory.artifacts) {
    const response = await request.get(`${baseUrl}/api/artifacts/${encodeURIComponent(artifact.artifact_id)}/preview`)
    expect(response.status(), artifact.artifact_id).toBe(200)
    const preview = await response.json()
    expect(preview).toMatchObject({ artifact_id: artifact.artifact_id, feedback_allowed: true })
    expect(preview.review?.governable).toBe(artifact.governable)
  }
})

test('representative current artifact categories and statuses open through Inventory', async ({ page }) => {
  await openDashboard(page)
  const inventory = await page.request.get(`${baseUrl}/api/artifacts`).then(response => response.json())
  const categories = [...new Set(inventory.artifacts.map(item => item.category))]
  const statuses = [...new Set(inventory.artifacts.map(item => item.status))]
  expect(categories).toEqual(expect.arrayContaining(['cross-functional', 'domain', 'operational', 'system']))
  expect(statuses).toEqual(expect.arrayContaining(['draft', 'processed', 'needs-review', 'current']))

  const representatives = new Map()
  for (const value of [...categories.map(category => ['category', category]), ...statuses.map(status => ['status', status])]) {
    const item = inventory.artifacts.find(artifact => artifact[value[0]] === value[1])
    representatives.set(item.artifact_id, item)
  }
  await page.getByRole('checkbox', { name: 'Include system files' }).check()
  const search = page.getByRole('searchbox', { name: 'Search inventory' })
  for (const artifact of representatives.values()) {
    await search.fill(artifact.artifact_id)
    const row = page.locator('.inventory-row').filter({ hasText: artifact.title }).first()
    await expect(row).toContainText(artifact.status)
    await row.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('heading', { name: artifact.title })).toBeVisible()
    await expect(dialog.getByRole('tabpanel')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(row).toBeFocused()
  }
})

test('legacy evaluation evidence remains inspectable through the current catalog', async ({ page }) => {
  await openDashboard(page)
  await page.getByRole('button', { name: 'Evaluations', exact: true }).click()
  await expect(page.locator('.evaluation-history')).toContainText('legacy-v1-all-fixture')
  await expect(page.locator('.evaluation-history')).toContainText('Legacy mixed')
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

test('narrow long proposal keeps its title and complete tab strip inside the dialog', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDashboard(page)
  const inventory = await page.request.get(`${baseUrl}/api/artifacts`).then(response => response.json())
  const needsReview = inventory.artifacts.filter(item => item.status === 'needs-review')
  const previews = await Promise.all(needsReview.map(item => (
    page.request.get(`${baseUrl}/api/artifacts/${encodeURIComponent(item.artifact_id)}/preview`).then(response => response.json())
  )))
  const proposal = previews.find(item => item.promotion_preview)
  expect(proposal).toBeTruthy()

  await page.getByRole('searchbox', { name: 'Search inventory' }).fill(proposal.artifact_id)
  await page.locator('.inventory-row').filter({ hasText: proposal.title }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('#artifact-heading').evaluate(node => {
    node.textContent = `proposal:${'unbroken'.repeat(20)}`
  })
  const geometry = await dialog.evaluate(node => {
    const documentElement = node.ownerDocument.documentElement
    const heading = node.querySelector('#artifact-heading')
    const tablist = node.querySelector('[role="tablist"]')
    const dialogBounds = node.getBoundingClientRect()
    const tablistBounds = tablist.getBoundingClientRect()
    const titleRange = node.ownerDocument.createRange()
    titleRange.selectNodeContents(heading)
    const tabs = [...tablist.querySelectorAll('[role="tab"]')]
    return {
      documentFits: documentElement.scrollWidth <= documentElement.clientWidth,
      dialogFits: node.scrollWidth <= node.clientWidth,
      titleFits: heading.scrollWidth <= heading.clientWidth,
      titleLines: titleRange.getClientRects().length,
      tablistFits: tablist.scrollWidth <= tablist.clientWidth,
      tabCount: tabs.length,
      dialogInsideViewport: dialogBounds.left >= 0
        && dialogBounds.right <= window.innerWidth
        && dialogBounds.top >= 0
        && dialogBounds.bottom <= window.innerHeight,
      tabsVisible: tabs.every(tab => {
        const bounds = tab.getBoundingClientRect()
        return bounds.left >= tablistBounds.left
          && bounds.right <= tablistBounds.right
          && bounds.left >= 0
          && bounds.right <= window.innerWidth
      }),
    }
  })

  expect(geometry).toMatchObject({
    documentFits: true,
    dialogFits: true,
    titleFits: true,
    tablistFits: true,
    tabCount: 3,
    dialogInsideViewport: true,
    tabsVisible: true,
  })
  expect(geometry.titleLines).toBeGreaterThan(1)
  await dialog.getByRole('tab', { name: 'Review & feedback' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Required feedback' })).toBeVisible()
})
