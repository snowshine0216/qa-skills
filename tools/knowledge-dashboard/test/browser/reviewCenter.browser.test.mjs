import { expect, test } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../../lib/env.mjs'
import { startServer } from '../../server.mjs'
import { createReviewCenterFixture, seedReviewCenterStatuses } from './reviewCenterFixtures.mjs'
import {
  inspectReviewCenterRows,
  REVIEW_CENTER_THEMES,
  REVIEW_CENTER_VIEWPORTS,
  writeReviewCenterCorrectionEvidence,
} from './reviewCenterCorrectionEvidence.mjs'
import { reviewCenterAcceptanceEvidence } from '../reviewCenterAcceptanceEvidence.mjs'

const evidenceRoot = join(resolveMainWorktreeRoot({ allowFallback: true }), 'output', 'playwright', 'knowledge-review-center', 'stage-6')
const correctionEvidenceRoot = join(process.cwd(), 'output', 'playwright', 'knowledge-review-center', 'ui-corrections')
const inlineStyleEvidenceRoot = join(process.cwd(), 'output', 'playwright', 'knowledge-review-center', 'inline-review-ui')
const mutationPatterns = Object.freeze({
  review: '**/api/artifacts/*/reviews',
  promotion: '**/api/artifacts/*/promotions',
})
const statusCases = Object.freeze([
  Object.freeze({ label: 'Draft', value: 'draft', id: 'operational:session-timeout', action: 'Promote', result: 'Published', kind: 'promotion' }),
  Object.freeze({ label: 'Needs review', value: 'needs-review', id: 'proposal:advanced-sort', action: 'Approve', result: 'Needs process', kind: 'review' }),
  Object.freeze({ label: 'Changes requested', value: 'changes-requested', id: 'proposal:advanced-sort', action: 'Retract request', result: 'Needs review', kind: 'review', seedChangeRequest: true }),
])
const recoveryCases = Object.freeze([
  Object.freeze({ code: 'REVIEW_REQUEST_CONFLICT', ...statusCases[1] }),
  Object.freeze({ code: 'REVIEW_STALE', ...statusCases[1] }),
  Object.freeze({ code: 'REVIEW_PROMOTION_CONFLICT', ...statusCases[0] }),
  Object.freeze({ code: 'PROMOTION_STALE', ...statusCases[0] }),
])

let fixture, server, baseURL
const testResults = []
const consoleDiagnostics = []
const failedRequests = []

const monitorPage = page => {
  page.on('console', message => {
    if (message.type() === 'error' && !/\b(400|409|500)\b|ERR_CONNECTION_RESET/.test(message.text())) {
      consoleDiagnostics.push(`${test.info().title}: ${message.text()}`)
    }
  })
  page.on('requestfailed', request => failedRequests.push({
    test: test.info().title, url: request.url(), error: request.failure()?.errorText ?? 'unknown',
  }))
}

const exactRow = (page, selector, id) => page.locator(selector).filter({ has: page.getByText(id, { exact: true }) })

const actionColors = root => root.evaluate(element => {
  const resolveToken = name => {
    const probe = document.createElement('span')
    probe.style.color = `var(${name})`
    element.append(probe)
    const value = getComputedStyle(probe).color
    probe.remove()
    return value
  }
  const color = selector => getComputedStyle(element.querySelector(selector)).color
  return {
    positive: color('.review-action--positive'), warning: color('.review-action--warning'),
    destructive: color('.review-action--destructive'), green: resolveToken('--green'),
    amber: resolveToken('--amber'), red: resolveToken('--red'), blanket: resolveToken('--blue'),
  }
})

const outlineEvidence = locator => locator.evaluate(element => {
  const style = getComputedStyle(element)
  return { style: style.outlineStyle, width: Number.parseFloat(style.outlineWidth) }
})

const inspectInlineActionStyles = async (root, content, rationale) => {
  const actions = root.locator('.review-action')
  await expect(content).toBeVisible()
  await expect(rationale).toBeVisible()
  await expect(actions).toHaveCount(3)
  expect(await actions.evaluateAll(buttons => buttons.every(button => button.getClientRects().length > 0))).toBe(true)
  const disabled = await actions.evaluateAll(buttons => buttons.map(button => ({
    height: button.getBoundingClientRect().height,
    minHeight: Number.parseFloat(getComputedStyle(button).minHeight),
    opacity: Number.parseFloat(getComputedStyle(button).opacity),
  })))
  expect(disabled.every(({ height, minHeight, opacity }) => height >= 44 && minHeight >= 44 && opacity > 0 && opacity < 1)).toBe(true)

  await rationale.focus()
  const focus = await outlineEvidence(rationale)
  expect(focus.style).not.toBe('none')
  expect(focus.width).toBeGreaterThanOrEqual(3)
  await rationale.fill('Token style browser evidence.')
  await expect(actions.first()).toBeEnabled()
  await rationale.focus()
  await rationale.press('Tab')
  await expect(actions.first()).toBeFocused()
  const enabledFocus = await outlineEvidence(actions.first())
  expect(enabledFocus.style).not.toBe('none')
  expect(enabledFocus.width).toBeGreaterThanOrEqual(3)
  const colors = await actionColors(root)
  expect(colors).toMatchObject({ positive: colors.green, warning: colors.amber, destructive: colors.red })
  expect([colors.positive, colors.warning, colors.destructive]).not.toContain(colors.blanket)
}

const seedInputState = async (page, input) => {
  if (!input.seedChangeRequest) return
  const preview = await (await page.request.get(`${baseURL}/api/artifacts/${encodeURIComponent(input.id)}/preview`)).json()
  const response = await page.request.post(`${baseURL}/api/artifacts/${encodeURIComponent(input.id)}/reviews`, {
    headers: { origin: baseURL }, data: {
    action: 'request-changes', actor: 'browser-fixture', comment: 'Seed browser Changes requested state.',
    expected_digest: preview.digest, expected_status: preview.review.status,
    expected_version: preview.version, request_id: `browser-seed-${Date.now()}`,
    },
  })
  if (!response.ok()) throw new Error(`Changes-requested seed failed: ${JSON.stringify(await response.json())}`)
}

const openInlineReview = async (page, surface, input) => {
  await seedInputState(page, input)
  await page.goto(baseURL)
  if (surface === 'queue') {
    await page.getByRole('button', { name: 'Review Center', exact: true }).click()
    await page.locator('#review-center-status').selectOption({ label: input.label })
    const root = exactRow(page, '.review-center-row', input.id)
    await expect(root).toHaveCount(1)
    await root.getByRole('button', { name: 'Show knowledge content' }).click()
    await expect(root.locator('.inline-preview-content')).toBeVisible()
    return {
      root,
      rationale: root.getByLabel('Update rationale'),
      action: root.getByRole('button', { name: input.action, exact: true }),
    }
  }
  await page.locator('#inventory-status').selectOption(input.value)
  await exactRow(page, '.inventory-row', input.id).click()
  const root = page.locator('.artifact-dialog')
  await expect(root).toBeVisible()
  await expect(root.getByRole('heading', { name: 'Governance review' })).toBeVisible()
  return {
    root,
    rationale: root.getByLabel('Update rationale'),
    action: root.getByRole('button', { name: input.action, exact: true }),
  }
}

const submitDirect = async (page, surface, input, rationale) => {
  const controls = await openInlineReview(page, surface, input)
  await expect(controls.action).toBeDisabled()
  await controls.rationale.fill(rationale)
  await expect(controls.action).toBeEnabled()
  const responsePromise = page.waitForResponse(response => (
    response.request().method() === 'POST' && response.url().includes(`/api/artifacts/${encodeURIComponent(input.id)}/`)
  ))
  await controls.action.click()
  const response = await responsePromise
  expect(response.ok()).toBe(true)
  const result = await response.json()
  expect(result.event?.event_id).toBeTruthy()
  await expect(page.locator('.review-action-dialog')).toHaveCount(0)
  await expect(page.locator('.notice')).toContainText('durable action result')
  return { controls, result }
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

test('review center exposes every lifecycle status and all direct action paths', async ({ page }) => {
  await page.goto(baseURL)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Review Center' })).toBeVisible()
  for (const status of fixture.statuses) {
    await page.locator('#review-center-status').selectOption({ label: status })
    await expect(page.locator('.review-center-list')).toBeVisible()
  }
  for (const input of statusCases) {
    const controls = await openInlineReview(page, 'queue', input)
    await expect(controls.action).toBeVisible()
  }
  await page.screenshot({ path: join(evidenceRoot, 'review-center-queue.png'), fullPage: true })
  await writeFile(join(evidenceRoot, 'review-center-snapshot.txt'), await page.locator('body').innerText())
})

for (const surface of ['inventory', 'queue']) {
  for (const input of statusCases) {
    test(`${surface} submits direct ${input.action} from ${input.label} and renders its durable result`, async ({ page }) => {
      const { controls, result } = await submitDirect(page, surface, input, `${surface} ${input.label} durable rationale.`)
      if (surface === 'inventory') {
        await expect(controls.root.locator('.dialog-header')).toContainText(input.result.toLowerCase().replaceAll(' ', '-'))
      }
      const center = await (await page.request.get(`${baseURL}/api/review-center`)).json()
      expect(center.decisions.some(item => item.event_id === result.event.event_id)).toBe(true)
    })
  }
}

for (const surface of ['inventory', 'queue']) {
  test(`${surface} keeps the frozen rationale visible and locked while submission is pending`, async ({ page }) => {
    let releaseRequest
    let markSeen
    const gate = new Promise(resolve => { releaseRequest = resolve })
    const seen = new Promise(resolve => { markSeen = resolve })
    await page.route(mutationPatterns.review, async route => {
      markSeen()
      await gate
      await route.continue()
    })
    const controls = await openInlineReview(page, surface, statusCases[1])
    await controls.rationale.fill('Frozen browser rationale.')
    await controls.action.click()
    await seen

    await expect(controls.root.getByRole('status')).toContainText('Submitting durable review action')
    await expect(controls.rationale).toHaveValue('Frozen browser rationale.')
    await expect(controls.rationale).toBeDisabled()
    await expect(controls.action).toBeDisabled()
    releaseRequest()
    await expect(page.locator('.notice')).toContainText('durable action result')
  })

  test(`${surface} renders a terminal direct error without same-ID retry`, async ({ page }) => {
    await page.route(mutationPatterns.review, route => route.fulfill({
      status: 400, contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'INVALID_REVIEW', message: 'Terminal review failure.' } }),
    }))
    const controls = await openInlineReview(page, surface, statusCases[1])
    await controls.rationale.fill('Correct this terminal failure.')
    await controls.action.click()

    await expect(controls.root.getByRole('status')).toContainText('Terminal review failure.')
    await expect(controls.root.getByRole('button', { name: 'Retry submission' })).toHaveCount(0)
    await expect(controls.rationale).toBeEnabled()
    await expect(controls.rationale).toHaveValue('Correct this terminal failure.')
  })

  test(`${surface} retries an unknown outcome with the identical request and visible rationale`, async ({ page }) => {
    const payloads = []
    await page.route(mutationPatterns.review, async route => {
      payloads.push(route.request().postDataJSON())
      if (payloads.length === 1) await route.abort('connectionreset')
      else await route.continue()
    })
    const controls = await openInlineReview(page, surface, statusCases[1])
    await controls.rationale.fill('Retry this exact browser payload.')
    await controls.action.click()
    const retry = controls.root.getByRole('button', { name: 'Retry submission' })

    await expect(retry).toBeVisible()
    await expect(controls.rationale).toHaveValue('Retry this exact browser payload.')
    await expect(controls.rationale).toBeDisabled()
    await retry.click()
    await expect(page.locator('.notice')).toContainText('durable action result')
    expect(payloads).toHaveLength(2)
    expect(payloads[1]).toEqual(payloads[0])
    expect(payloads[1].request_id).toBe(payloads[0].request_id)
  })
}

for (const surface of ['inventory', 'queue']) {
  for (const input of recoveryCases) {
    test(`${surface} refreshes ${input.code} against the authoritative direct binding`, async ({ page }) => {
      await page.route(mutationPatterns[input.kind], route => route.fulfill({
        status: 409, contentType: 'application/json',
        body: JSON.stringify({ error: { code: input.code, message: `${input.code} browser recovery.` } }),
      }))
      const controls = await openInlineReview(page, surface, input)
      const rationale = `${surface} retains ${input.code} rationale.`
      await controls.rationale.fill(rationale)
      await controls.action.click()

      await expect(controls.root.getByRole('status')).toContainText(`${input.code} browser recovery.`)
      await expect(controls.root.getByRole('button', { name: 'Retry submission' })).toHaveCount(0)
      await expect(controls.rationale).toHaveValue(rationale)
      await expect(controls.rationale).toBeEnabled()
      await expect(controls.action).toBeEnabled()
    })
  }
}

test('submits Promote directly and dismisses the durable success banner', async ({ page }) => {
  const { result } = await submitDirect(page, 'queue', statusCases[0], 'Ready for direct publication.')
  expect(result).toMatchObject({ status: 'published', event: { type: 'review.promoted', resulting_status: 'published' } })
  await page.locator('#review-center-status').selectOption({ label: 'Published' })
  await expect(exactRow(page, '.review-center-row', statusCases[0].id)).toContainText('Published')
  await expect(page.locator('.review-action-dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Dismiss message' }).click()
  await expect(page.locator('.notice')).toHaveCount(0)
})

test('keeps a real stale draft inline action open for authoritative correction', async ({ page }) => {
  const controls = await openInlineReview(page, 'inventory', statusCases[0])
  await controls.rationale.fill('Ready for the next direct stage.')
  await fixture.makeDraftStale()
  await controls.action.click()

  await expect(controls.root.getByRole('status')).toContainText(/stale|changed/i)
  await expect(controls.root.getByRole('button', { name: 'Retry submission' })).toHaveCount(0)
  await expect(controls.rationale).toBeEnabled()
})

test('production-length direct layout stays collision-free across responsive themes', async ({ browser }) => {
  test.setTimeout(90_000)
  for (const viewport of REVIEW_CENTER_VIEWPORTS) {
    for (const theme of REVIEW_CENTER_THEMES) {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
      const page = await context.newPage()
      monitorPage(page)
      await page.addInitScript(selected => localStorage.setItem('qa-knowledge-dashboard-theme', selected), theme)
      await page.goto(baseURL)
      await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()
      expect(await page.locator('body').evaluate(element => element.scrollWidth <= window.innerWidth + 1)).toBe(true)
      await writeReviewCenterCorrectionEvidence({ page, outputRoot: correctionEvidenceRoot, state: 'inventory', viewport: viewport.id, theme })
      await page.getByRole('button', { name: 'Review Center', exact: true }).click()
      const rows = page.locator('.review-center-row')
      await expect(rows).not.toHaveCount(0)
      const rowGeometry = await inspectReviewCenterRows(rows)
      expect(rowGeometry.valid).toBe(true)
      expect(rowGeometry.results.every(result => result.valid)).toBe(true)
      const productionRow = exactRow(page, '.review-center-row', fixture.productionLengthArtifact.artifact_id)
      await productionRow.getByRole('button', { name: 'Show knowledge content' }).click()
      await productionRow.getByLabel('Update rationale').fill('Responsive direct rationale.')
      await expect(productionRow.getByRole('button', { name: 'Approve' })).toBeEnabled()
      await writeReviewCenterCorrectionEvidence({ page, outputRoot: correctionEvidenceRoot, state: 'queue', viewport: viewport.id, theme })
      await context.close()
    }
  }
})

test('PW-INLINE-STYLE-001 keeps Queue content, rationale, and semantic actions accessible across themes and viewports', async ({ browser }) => {
  test.setTimeout(90_000)
  await mkdir(inlineStyleEvidenceRoot, { recursive: true })
  for (const viewport of REVIEW_CENTER_VIEWPORTS) {
    for (const theme of REVIEW_CENTER_THEMES) {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
      const page = await context.newPage()
      await page.addInitScript(selected => localStorage.setItem('qa-knowledge-dashboard-theme', selected), theme)
      const controls = await openInlineReview(page, 'queue', statusCases[1])
      const content = controls.root.locator('.inline-preview-content')
      await inspectInlineActionStyles(controls.root, content, controls.rationale)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
      expect(await controls.root.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      if (viewport.width <= 560) {
        const stacked = await controls.root.evaluate(element => {
          const contentCell = element.querySelector('.review-row-context').getBoundingClientRect()
          const actionCell = element.querySelector('.review-row-actions').getBoundingClientRect()
          return actionCell.top >= contentCell.bottom - 1
        })
        expect(stacked).toBe(true)
      }
      await page.screenshot({
        path: join(inlineStyleEvidenceRoot, `s4-queue-${theme}-${viewport.id}.png`),
        fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css',
      })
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
  expect(cardLayout.every(card => card.contained && card.withinViewport && card.overflow <= 1)).toBe(true)
  for (const control of [
    page.getByRole('searchbox', { name: 'Search inventory' }), page.locator('#inventory-status'),
    page.locator('#inventory-type'), page.locator('#inventory-sort'),
  ]) {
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
