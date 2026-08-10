import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../../lib/env.mjs'
import { startServer } from '../../server.mjs'
import { createKnowledgeOpsFixture, seedLegacyEvaluation, seedSyncLedger } from './knowledgeOpsFixture.mjs'
import { startKnowledgeOpsOracle } from './knowledgeOpsOracle.mjs'

const destinations = ['Inventory', 'Review Center', 'Sync', 'Evaluations', 'Golden Plans', 'Retrieval lab', 'Glossary', 'Activity']
const viewIds = ['inventory', 'review-center', 'sync', 'evaluation', 'golden', 'retrieval', 'glossary', 'activity']
let fixture, production, productionUrl, oracle
const evidenceRoot = join(resolveMainWorktreeRoot({ allowFallback: true }), 'output', 'playwright', 'knowledge-ops', 'v1')
const inlineStyleEvidenceRoot = join(process.cwd(), 'output', 'playwright', 'knowledge-review-center', 'inline-review-ui')

const capture = async (page, area, name, project, { fullPage = true } = {}) => {
  const root = join(evidenceRoot, area)
  await mkdir(root, { recursive: true })
  await page.screenshot({ path: join(root, `${name}-${project}.png`), fullPage, animations: 'disabled', caret: 'hide', scale: 'css' })
}

const inspectInventoryActionStyles = async dialog => {
  const content = dialog.locator('.proposal-preview')
  const governance = dialog.locator('.artifact-governance')
  const rationale = governance.getByLabel('Update rationale')
  const actions = governance.locator('.review-action')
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
  expect(await rationale.evaluate(element => Number.parseFloat(getComputedStyle(element).outlineWidth))).toBeGreaterThanOrEqual(3)
  await rationale.fill('Inventory token style browser evidence.')
  await expect(actions.first()).toBeEnabled()
  await rationale.focus()
  await rationale.press('Tab')
  await expect(actions.first()).toBeFocused()
  expect(await actions.first().evaluate(element => Number.parseFloat(getComputedStyle(element).outlineWidth))).toBeGreaterThanOrEqual(3)
  const colors = await governance.evaluate(element => {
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
  expect(colors).toMatchObject({ positive: colors.green, warning: colors.amber, destructive: colors.red })
  expect([colors.positive, colors.warning, colors.destructive]).not.toContain(colors.blanket)
}

const visualDifference = async (page, expected, actual, threshold = 0.15) => page.evaluate(async input => {
  const decode = async encoded => {
    const binary = atob(encoded)
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0))
    return createImageBitmap(new Blob([bytes], { type: 'image/png' }))
  }
  const [left, right] = await Promise.all([decode(input.expected), decode(input.actual)])
  if (left.width !== right.width || left.height !== right.height) return 1
  const pixels = image => {
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, image.width, image.height).data
  }
  const [a, b] = [pixels(left), pixels(right)]
  const channelLimit = 255 * input.threshold
  let changed = 0
  for (let offset = 0; offset < a.length; offset += 4) {
    if (Math.max(Math.abs(a[offset] - b[offset]), Math.abs(a[offset + 1] - b[offset + 1]), Math.abs(a[offset + 2] - b[offset + 2]), Math.abs(a[offset + 3] - b[offset + 3])) > channelLimit) changed += 1
  }
  return changed / (a.length / 4)
}, { expected: expected.toString('base64'), actual: actual.toString('base64'), threshold })

const closeServer = server => new Promise(resolve => server.close(resolve))
const prepareClipboardProbe = async (page, browserName) => {
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: productionUrl })
    return () => page.evaluate(() => navigator.clipboard.readText())
  }
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: Object.freeze({
        writeText: async text => { window.__qaClipboardText = String(text) },
      }),
    })
  })
  return () => page.evaluate(() => window.__qaClipboardText)
}
const openProduction = async page => {
  await page.goto(productionUrl)
  await expect(page.locator('#knowledge-ops-console[data-design-contract="knowledge-ops-console"]')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('heading', { name: 'Knowledge inventory' })).toBeVisible()
}

const inventoryStatuses = Object.freeze(['draft', 'needs-review', 'needs-process', 'changes-requested', 'published', 'processed', 'rejected'])
const inventoryLabel = Object.freeze({ draft: 'Draft', 'needs-review': 'Needs review', 'needs-process': 'Needs process', 'changes-requested': 'Changes requested', published: 'Published', processed: 'Processed', rejected: 'Rejected' })
const inventoryRow = (page, fileName) => page.locator('.inventory-row').filter({ hasText: fileName })
const systemRow = (page, fileName) => page.locator('.system-row').filter({ hasText: fileName })
const seedInventoryStatuses = async () => {
  const { artifacts } = await (await fetch(`${productionUrl}/api/artifacts`)).json()
  const ordered = [...artifacts].toSorted((left, right) => (
    left.artifact_id === 'proposal:advanced-sort' ? -1 : right.artifact_id === 'proposal:advanced-sort' ? 1 : 0
  ))
  const seededStatuses = ['needs-review', 'draft', 'needs-process', 'changes-requested', 'published', 'processed', 'rejected']
  const statusById = new Map(ordered.map((artifact, index) => [artifact.artifact_id, seededStatuses[index % seededStatuses.length]]))
  const records = artifacts.map(artifact => {
    const projected_status = statusById.get(artifact.artifact_id)
    return {
      artifact_id: artifact.artifact_id, artifact_digest: artifact.digest, source_path: artifact.path,
      base_status: artifact.status, projected_status, latest_event_id: `inventory-status-${artifact.artifact_id}`,
      latest_action: `review.${projected_status}`,
      comment: ['changes-requested', 'rejected'].includes(projected_status) ? `Fixture reason for ${projected_status}.` : null,
      actor: 'inventory-status-fixture', updated_at: '2026-08-08T00:00:00.000Z', evidence_refs: [],
    }
  })
  await mkdir(join(fixture.roots.stateRoot, 'review-state'), { recursive: true })
  await writeFile(join(fixture.roots.stateRoot, 'review-state', 'current.json'), `${JSON.stringify({ schema_version: 1, records }, null, 2)}\n`)
}

test.beforeAll(async () => {
  fixture = await createKnowledgeOpsFixture()
  await seedLegacyEvaluation(fixture.roots.evaluationRoot)
  production = await startServer({ testRoots: fixture.roots, port: 0, syncMode: 'fixture' })
  productionUrl = `http://127.0.0.1:${production.address().port}`
  oracle = await startKnowledgeOpsOracle()
})

test.afterAll(async () => {
  await closeServer(production)
  await oracle.close()
  await fixture.dispose()
})

test.beforeEach(async ({ page }, testInfo) => {
  await production.waitForIdle()
  await fixture.resetReviewState()
  await fixture.resetSyncState()
  await fixture.resetEvaluationState()
  const theme = testInfo.project.metadata.theme ?? 'dark'
  await page.addInitScript(selected => {
    if (sessionStorage.getItem('knowledge-ops-theme-seeded')) return
    localStorage.clear()
    if (selected === 'light') localStorage.setItem('qa-knowledge-dashboard-theme', 'light')
    sessionStorage.setItem('knowledge-ops-theme-seeded', 'true')
  }, theme)
})

test('PW-SHELL-001 opens in the matrix theme on Inventory with one clean application landmark', async ({ page }, testInfo) => {
  await page.goto(oracle.url)
  await expect(page.locator('[data-design-version="2026-08-04-v1"]')).toBeVisible()
  await expect(page.getByRole('navigation').getByRole('button')).toHaveCount(5)
  const oracleTopbar = await page.locator('.ko-topbar').screenshot({ animations: 'disabled' })
  await capture(page, 'oracle', 'stage-1-shell', testInfo.project.name)
  const errors = []
  page.on('console', message => { if (message.type() === 'error' && message.location().url.startsWith(productionUrl)) errors.push(message.text()) })
  await openProduction(page)
  await expect(page.locator('html')).toHaveAttribute('data-theme', testInfo.project.metadata.theme ?? 'dark')
  await expect(page.getByRole('main')).toHaveCount(1)
  await expect(page.getByRole('navigation').getByRole('button')).toHaveText(destinations)
  await expect(page.getByRole('button', { name: 'Inventory', exact: true })).toHaveAttribute('aria-current', 'page')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  if (testInfo.project.name === 'MX-01') {
    expect(await visualDifference(page, oracleTopbar, await page.locator('.topbar').screenshot({ animations: 'disabled' }))).toBeLessThanOrEqual(0.005)
  }
  expect(errors).toEqual([])
  await capture(page, 'production', 'stage-1-shell', testInfo.project.name)
})

test('PW-SHELL-002 keeps exactly one destination selected and visible', async ({ page }) => {
  await openProduction(page)
  for (const [index, name] of destinations.entries()) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.locator('.nav [aria-current="page"]')).toHaveCount(1)
    await expect(page.locator(`[data-view-panel="${viewIds[index]}"]`)).toBeVisible()
  }
})

test('PW-SHELL-003 sends Ctrl or Cmd K to Inventory search from every destination', async ({ page }) => {
  await openProduction(page)
  for (const name of destinations) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+K' : 'Control+K')
    await expect(page.getByRole('button', { name: 'Inventory', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('searchbox', { name: 'Search inventory' })).toBeFocused()
  }
  const search = page.getByRole('searchbox', { name: 'Search inventory' })
  await search.pressSequentially('Advanced Sort')
  await expect(search).toHaveValue('Advanced Sort')
  await expect(page.locator('.inventory-row')).toHaveCount(1)
})

test('PW-THEME-001 toggles with an icon-only accessible control and no shift', async ({ page }, testInfo) => {
  await openProduction(page)
  const current = testInfo.project.metadata.theme ?? 'dark'
  const next = current === 'dark' ? 'light' : 'dark'
  const toggle = page.getByRole('button', { name: `Switch to ${next} theme` })
  const before = await page.locator('.shell').boundingBox()
  await toggle.click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', next)
  await expect(page.getByRole('button', { name: `Switch to ${current} theme` })).toBeVisible()
  await expect(page.locator('.theme-toggle')).not.toContainText(/light|dark/i)
  expect(await page.locator('.shell').boundingBox()).toEqual(before)
  await capture(page, 'production', 'stage-1-shell-light', testInfo.project.name)
})

test('PW-THEME-002 persists both explicit themes across reloads', async ({ page }) => {
  await openProduction(page)
  const theme = await page.locator('html').getAttribute('data-theme')
  if (theme !== 'dark') await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('PW-HELP-001 opens focused complete Help from every destination', async ({ page }, testInfo) => {
  await page.goto(oracle.url)
  await page.getByRole('button', { name: 'Help', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'How Knowledge Ops works' })).toBeVisible()
  const oracleDialogHeader = await page.getByRole('dialog', { name: 'How Knowledge Ops works' }).locator('.ko-dialog-header').screenshot({ animations: 'disabled' })
  await capture(page, 'oracle', 'stage-1-help', testInfo.project.name, { fullPage: false })
  await openProduction(page)
  for (const [index, name] of destinations.entries()) {
    await page.getByRole('button', { name, exact: true }).click()
    await page.getByRole('button', { name: 'Help', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'How Knowledge Ops works' })
    await expect(dialog).toContainText('Inventory')
    await expect(dialog).toContainText('Sync')
    await expect(dialog).toContainText('Evaluations')
    await expect(dialog).toContainText('Golden Plans')
    await expect(dialog).toContainText('Retrieval lab')
    await expect(dialog).toContainText('never approves or publishes automatically')
    await expect(page.getByRole('button', { name: 'Close help' })).toBeFocused()
    await expect(page.locator('.app-content')).toHaveAttribute('inert', '')
    if (index === 0 && testInfo.project.name === 'MX-01') expect(await visualDifference(page, oracleDialogHeader, await dialog.locator('.dialog-header').screenshot({ animations: 'disabled' }))).toBeLessThanOrEqual(0.001)
    if (index === 0) await capture(page, 'production', 'stage-1-help', testInfo.project.name, { fullPage: false })
    await page.keyboard.press('Escape')
  }
})

test('PW-HELP-002 closes by Escape and Close and restores Help focus', async ({ page }) => {
  await openProduction(page)
  const help = page.getByRole('button', { name: 'Help', exact: true })
  await help.click()
  await page.keyboard.press('Escape')
  await expect(help).toBeFocused()
  await help.click()
  await page.getByRole('button', { name: 'Close help' }).click()
  await expect(help).toBeFocused()
})

test('PW-INV-001 lists the complete operator fixture independently of system files', async ({ page }, testInfo) => {
  await openProduction(page)
  await expect(page.locator('.inventory-row')).toHaveCount(6)
  await expect(page.getByText('6 operator artifacts · count complete', { exact: true })).toBeVisible()
  await expect(page.locator('.system-row')).toHaveCount(0)
  await capture(page, 'production', 'stage-2-inventory', testInfo.project.name)
})

test('PW-INV-002 searches title source feature and tags without losing the query', async ({ page }) => {
  await openProduction(page)
  const search = page.getByRole('searchbox', { name: 'Search inventory' })
  for (const query of ['Advanced Sort', 'BCIN-8337', 'sorting']) {
    await search.fill(query)
    const row = page.locator('.inventory-row')
    await expect(row).toHaveCount(1)
    await expect(row).toContainText('advanced-sort.json')
    await expect(row).toContainText('proposal:advanced-sort')
    await expect(row).toContainText('staging/advanced-sort.json')
  }
})

test('PW-INV-003 filters processed unprocessed domain and golden artifacts', async ({ page }) => {
  await openProduction(page)
  await page.locator('#inventory-status').selectOption('processed')
  await expect(page.locator('.inventory-row')).toHaveCount(0)
  await page.locator('#inventory-status').selectOption('all')
  await page.locator('#inventory-type').selectOption('golden')
  await expect(page.locator('.inventory-row')).toContainText('BCVE-6124.json')
})

test('PW-INV-004 keeps rejected knowledge visible under All', async ({ page }) => {
  await openProduction(page)
  const row = inventoryRow(page, 'snapshot-email.md')
  await expect(row).toContainText('domain:snapshot-email')
  await expect(row).toContainText('domain/snapshot-email.md')
  await expect(row).toContainText('Rejected')
})

test('PW-INV-008 presents and filters all seven projected statuses in Inventory after Review Center actions', async ({ page }) => {
  await seedInventoryStatuses()
  await openProduction(page)
  await page.getByRole('checkbox', { name: 'Include system files' }).check()
  await expect(page.locator('#inventory-status option')).toHaveText([
    'All statuses', 'Draft', 'Needs review', 'Needs process',
    'Changes requested', 'Published', 'Processed', 'Rejected',
  ])
  for (const status of inventoryStatuses) {
    await page.locator('#inventory-status').selectOption(status)
    const badges = page.locator('.inventory-row .badge')
    await expect(badges.first()).toHaveText(inventoryLabel[status])
    expect(new Set(await badges.allTextContents())).toEqual(new Set([inventoryLabel[status]]))
  }
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Needs review')
  const queueRow = page.locator('.review-center-row').filter({ hasText: 'proposal:advanced-sort' })
  await queueRow.getByRole('button', { name: 'Show knowledge content' }).click()
  await expect(queueRow.locator('.inline-preview-content')).toBeVisible()
  await queueRow.getByLabel('Update rationale').fill('Add the reusable subtotal invariant.')
  await queueRow.getByRole('button', { name: 'Request changes', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.notice')).toContainText('durable action result')
  await page.getByRole('button', { name: 'Inventory', exact: true }).click()
  await expect(page.locator('.inventory-stat').filter({ hasText: 'Changes requested' })).toContainText('1')
  await page.locator('#inventory-status').selectOption('changes-requested')
  const changed = page.locator('.inventory-row')
  await expect(changed).toHaveCount(1)
  await expect(changed).toContainText('Changes requested')
  await expect(changed).toContainText('Add the reusable subtotal invariant.')
})

test('PW-INV-005 sorts by title status and recent update deterministically', async ({ page }) => {
  await openProduction(page)
  await page.locator('#inventory-sort').selectOption('title')
  const titles = await page.locator('.row-title').allTextContents()
  expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)))
  await page.locator('#inventory-sort').selectOption('status')
  await expect(page.locator('#inventory-sort')).toHaveValue('status')
})

test('PW-INV-006 preserves an explicit selection through a still-matching filter', async ({ page }) => {
  await openProduction(page)
  await inventoryRow(page, 'advanced-sort.json').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('#inventory-status').selectOption('needs-review')
  await inventoryRow(page, 'advanced-sort.json').click()
  await expect(page.getByRole('dialog')).toContainText('Advanced Sort')
})

test('PW-INV-007 does not jump to the top when filtering golden data', async ({ page }) => {
  await openProduction(page)
  const before = await page.evaluate(() => {
    const inventoryType = document.querySelector('#inventory-type')
    if (!inventoryType) throw new Error('Inventory type filter is unavailable')
    inventoryType.scrollIntoView()
    return scrollY
  })
  expect(before).toBeGreaterThan(0)
  await page.locator('#inventory-type').selectOption('golden')
  await expect(page.locator('.inventory-row')).toHaveCount(1)
  const after = await page.evaluate(() => ({
    scrollY,
    maximumScrollY: Math.max(0, document.documentElement.scrollHeight - innerHeight),
  }))
  expect(after.scrollY).toBe(Math.min(before, after.maximumScrollY))
})

test('PW-SYSTEM-001 explains the system toggle beside the control', async ({ page }) => {
  await openProduction(page)
  await expect(page.locator('.system-toggle')).toContainText('read-only files hidden')
  await expect(page.locator('.system-toggle')).toContainText('excluded from retrieval and review')
})

test('PW-SYSTEM-002 pins all included system files above operator artifacts', async ({ page }, testInfo) => {
  await openProduction(page)
  await page.getByRole('checkbox', { name: 'Include system files' }).check()
  await expect(page.locator('.system-row')).toHaveCount(2)
  await expect(page.locator('.inventory-row').nth(0)).toHaveClass(/system-row/)
  await expect(page.locator('.inventory-row').nth(1)).toHaveClass(/system-row/)
  await capture(page, 'production', 'stage-2-system-included', testInfo.project.name)
})

test('PW-SYSTEM-003 keeps system details free of direct governance actions', async ({ page }, testInfo) => {
  await openProduction(page)
  await page.getByRole('checkbox', { name: 'Include system files' }).check()
  await systemRow(page, 'manifest.json').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('READ-ONLY SYSTEM FILE')
  await expect(dialog.getByRole('tab')).toHaveText(['Knowledge content', 'Lineage'])
  await expect(dialog.getByLabel('Update rationale')).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: /approve|reject/i })).toHaveCount(0)
  await capture(page, 'production', 'stage-2-system-detail', testInfo.project.name, { fullPage: false })
})

test('PW-DETAIL-001 opens selected artifact in a focused modal', async ({ page }) => {
  await openProduction(page)
  await page.locator('.inventory-row').first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Close artifact details' })).toBeFocused()
  await expect(page.locator('.app-content')).toHaveAttribute('inert', '')
})

test('PW-DETAIL-002 opens Knowledge content on the exact focused tab set', async ({ page }) => {
  await openProduction(page)
  await inventoryRow(page, 'advanced-sort.json').click()
  await expect(page.getByRole('tab')).toHaveText(['Knowledge content', 'Lineage'])
  await expect(page.getByRole('tab', { name: 'Knowledge content' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tab', { name: 'Summary' })).toHaveCount(0)
  await expect(page.getByRole('tabpanel')).toContainText('Advanced Sort may order metrics')
})

test('PW-DETAIL-004 renders the exact candidate before bounded source proposal JSON', async ({ page }) => {
  await openProduction(page)
  await inventoryRow(page, 'advanced-sort.json').click()
  const panel = page.getByRole('tabpanel')
  await expect(panel.getByText('Candidate publication', { exact: true })).toBeVisible()
  await expect(panel.getByText('Bounded source proposal JSON', { exact: true })).toBeVisible()
  await expect(panel.getByText('Source artifact title', { exact: true })).toBeVisible()
  await expect(panel.getByText('Source artifact ID', { exact: true })).toBeVisible()
  await expect(panel.getByText('Source snapshot / digest', { exact: true })).toBeVisible()
  await expect(panel.getByText('Body source path', { exact: true })).toBeVisible()
  await expect(panel.locator('.candidate-meta')).toContainText('sha256:')
  await expect(panel.locator('.candidate-publication pre')).toContainText('status: reviewed')
  await expect(panel.locator('.source-proposal pre')).toContainText('"status": "staging"')
  expect(await panel.evaluate(node => Boolean(node.querySelector('.candidate-publication').compareDocumentPosition(node.querySelector('.source-proposal')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true)
})

test('PW-DETAIL-005 discloses shared-resolver preview fallback explicitly', async ({ page }) => {
  await page.route('**/api/artifacts/*/preview', async route => {
    const response = await route.fetch()
    const body = await response.json()
    await route.fulfill({ response, json: body.promotion_preview ? {
      ...body,
      promotion_preview: { ...body.promotion_preview, body_source: 'body-preview', body_source_path: 'staging/missing.md', fallback_reason: 'ENOENT' },
    } : body })
  })
  await openProduction(page)
  await inventoryRow(page, 'advanced-sort.json').click()
  await expect(page.getByRole('note')).toContainText('Preview fallback used')
  await expect(page.getByRole('note')).toContainText('ENOENT')
})

test('PW-DETAIL-003 shows concise domain knowledge without copied QA-plan steps', async ({ page }, testInfo) => {
  await openProduction(page)
  await inventoryRow(page, 'advanced-sort.json').click()
  await page.getByRole('tab', { name: 'Knowledge content' }).click()
  const panel = page.getByRole('tabpanel')
  await expect(panel).toContainText('reusable invariant')
  await expect(panel).not.toContainText(/test plan|test step|precondition/i)
  await capture(page, 'production', 'stage-2-domain-knowledge', testInfo.project.name, { fullPage: false })
})

test('PW-REF-001 opens the exact tracked JSON reference instead of a toast', async ({ page }, testInfo) => {
  await openProduction(page)
  await page.getByRole('checkbox', { name: 'Include system files' }).check()
  await systemRow(page, 'manifest.json').click()
  await page.getByRole('tab', { name: 'Lineage' }).click()
  await page.getByRole('button', { name: /Open exact reference/ }).click()
  const reference = page.getByRole('dialog')
  await expect(reference).toContainText('knowledge/runs/sync-all-a193/manifest.json')
  await expect(reference.locator('pre')).toContainText('all-configured-sources')
  await capture(page, 'production', 'stage-2-exact-manifest', testInfo.project.name, { fullPage: false })
})

test('PW-REF-002 opens exact Markdown source content in the same viewer', async ({ page }) => {
  await openProduction(page)
  await inventoryRow(page, 'error-dismiss.md').click()
  await page.getByRole('tab', { name: 'Lineage' }).click()
  await page.getByRole('button', { name: /Open exact reference/ }).click()
  await expect(page.getByRole('dialog').locator('pre')).toContainText('Dismissible error recovery')
})

test('PW-REF-003 confines unknown references with a safe 404 response', async ({ request }) => {
  const response = await request.get(`${productionUrl}/api/references/ref%3Aunknown`)
  expect(response.status()).toBe(404)
  expect(await response.json()).toEqual({ error: 'Unknown reference "ref:unknown"' })
})

test('PW-MODAL-001 restores artifact focus and page scroll after close', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await openProduction(page)
  const row = page.locator('.inventory-row').first()
  await row.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
  await expect(row).toBeFocused()
})

test('PW-MODAL-002 restores nested focus to the artifact then to its row', async ({ page }) => {
  await openProduction(page)
  const row = page.locator('.inventory-row').first()
  await row.click()
  await page.getByRole('tab', { name: 'Lineage' }).click()
  const referenceButton = page.getByRole('button', { name: /Open exact reference/ })
  await referenceButton.click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(row).toBeFocused()
})

const openAdvancedSortReview = async page => {
  await openProduction(page)
  await inventoryRow(page, 'advanced-sort.json').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('tab', { name: 'Knowledge content' })).toHaveAttribute('aria-selected', 'true')
  await expect(dialog.locator('.artifact-governance')).toBeVisible()
  return dialog
}
const submitDirectInventoryAction = async (page, name, rationale) => {
  const dialog = page.getByRole('dialog')
  const governance = dialog.locator('.artifact-governance')
  await governance.getByLabel('Update rationale').fill(rationale)
  await expect(governance.getByRole('button', { name, exact: true })).toBeEnabled()
  await governance.getByRole('button', { name, exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await expect(page.locator('.notice')).toContainText('durable action result')
  return dialog
}

test('PW-FEED-INV-001 exposes direct governance only for actionable artifact statuses', async ({ page }) => {
  await openProduction(page)
  const cases = [
    ['save-as-state.md', []],
    ['advanced-sort.json', ['Approve', 'Request changes', 'Reject']],
    ['session-timeout.md', ['Request changes', 'Reject']],
    ['snapshot-email.md', []],
  ]
  for (const [fileName, expectedActions] of cases) {
    await inventoryRow(page, fileName).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('tab')).toHaveText(['Knowledge content', 'Lineage'])
    const governanceActions = dialog.getByRole('button', { name: /^(Approve|Promote|Request changes|Reject)$/ })
    await expect(governanceActions).toHaveText(expectedActions)
    await expect(dialog.getByLabel('Update rationale')).toHaveCount(expectedActions.length ? 1 : 0)
    await page.keyboard.press('Escape')
  }
  await page.getByRole('checkbox', { name: 'Include system files' }).check()
  await page.locator('.system-row').first().click()
  await expect(page.getByRole('dialog').getByLabel('Update rationale')).toHaveCount(0)
  await expect(page.getByRole('dialog').getByRole('button', { name: /^(Approve|Promote|Request changes|Reject)$/ })).toHaveCount(0)
})

test('PW-FEED-INV-002 preserves status when a direct rationale is edited without submission', async ({ page }) => {
  await openProduction(page)
  const row = inventoryRow(page, 'session-timeout.md')
  await expect(row).toContainText('Draft')
  await row.click()
  await page.getByRole('dialog').getByLabel('Update rationale').fill('Keep recovery steps explicit for relogin.')
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(row).toContainText('Draft')
})

test('PW-REV-001 reviews governable candidates directly inside Inventory details', async ({ page }) => {
  const dialog = await openAdvancedSortReview(page)
  const panel = dialog.getByRole('tabpanel')
  const governance = panel.locator('.artifact-governance')
  await expect(governance.getByRole('button')).toHaveText(['Approve', 'Request changes', 'Reject'])
  await expect(panel).toContainText('separate apply workflow')
  await expect(panel.locator('.proposal-preview')).toBeVisible()
  await expect(governance.getByLabel('Update rationale')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(1)
})

test('PW-REV-002 co-locates required rationale with disabled direct actions and no confirmation modal', async ({ page }) => {
  const dialog = await openAdvancedSortReview(page)
  const governance = dialog.locator('.artifact-governance')
  const rationale = governance.getByLabel('Update rationale')
  await expect(rationale).toBeVisible()
  await expect(governance.getByRole('button', { name: 'Request changes' })).toBeDisabled()
  await expect(page.getByRole('dialog')).toHaveCount(1)
})

test('PW-REV-003 rejects an empty change request at the co-located direct gate', async ({ page }, testInfo) => {
  const dialog = await openAdvancedSortReview(page)
  const governance = dialog.locator('.artifact-governance')
  await expect(governance.getByLabel('Update rationale')).toHaveValue('')
  await expect(governance.getByRole('button', { name: 'Request changes' })).toBeDisabled()
  await capture(page, 'production', 'stage-3-request-validation', testInfo.project.name, { fullPage: false })
})

test('PW-REV-004 clears request validation immediately when the operator types', async ({ page }) => {
  const dialog = await openAdvancedSortReview(page)
  const governance = dialog.locator('.artifact-governance')
  const field = governance.getByLabel('Update rationale')
  await field.fill('Clarify subtotal behavior.')
  await expect(field).toBeFocused()
  await expect(governance.getByRole('button', { name: 'Request changes' })).toBeEnabled()
  await expect(governance).not.toContainText('Add a rationale to enable review actions.')
})

test('PW-REV-005 records the current active request and exposes its direct retract action', async ({ page }, testInfo) => {
  await openAdvancedSortReview(page)
  const dialog = await submitDirectInventoryAction(page, 'Request changes', 'State the reusable subtotal invariant.')
  await expect(dialog.getByText('Changes requested', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Retract request' })).toBeVisible()
  await capture(page, 'production', 'stage-3-active-request', testInfo.project.name, { fullPage: false })
})

test('PW-REV-006 derives an active request again after reload', async ({ page }) => {
  await openAdvancedSortReview(page)
  await submitDirectInventoryAction(page, 'Request changes', 'Keep null sorting stable.')
  await page.reload()
  await inventoryRow(page, 'advanced-sort.json').click()
  const reviewPanel = page.getByRole('tabpanel')
  await expect(reviewPanel.getByText('Changes requested', { exact: true })).toBeVisible()
  await expect(reviewPanel.getByText('Keep null sorting stable.')).toBeVisible()
})

test('PW-REV-007 retracts without deleting the original Activity event', async ({ page }, testInfo) => {
  await openAdvancedSortReview(page)
  await submitDirectInventoryAction(page, 'Request changes', 'Clarify null sorting.')
  await submitDirectInventoryAction(page, 'Retract request', 'The change request has been addressed.')
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Request changes' })).toBeVisible()
  await page.getByRole('button', { name: 'Close artifact details' }).click()
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  await expect(page.getByText(/Requested changes to/)).toBeVisible()
  await expect(page.locator('.activity-stream').getByText(/Retracted change request/)).toBeVisible()
  await capture(page, 'production', 'stage-3-retracted-activity', testInfo.project.name)
})

test('PW-REV-008 approval replaces an active request but never claims publication', async ({ page }, testInfo) => {
  await openAdvancedSortReview(page)
  await submitDirectInventoryAction(page, 'Request changes', 'Clarify scope.')
  const dialog = await submitDirectInventoryAction(page, 'Approve', 'The review evidence is complete.')
  await expect(dialog.locator('.dialog-header')).toContainText('needs-process')
  await expect(dialog).not.toContainText('Published')
  await capture(page, 'production', 'stage-3-approved', testInfo.project.name, { fullPage: false })
})

test('PW-REV-009 rejection preserves source evidence and system records stay action-free', async ({ page }, testInfo) => {
  await openAdvancedSortReview(page)
  await submitDirectInventoryAction(page, 'Reject', 'The source evidence is not reusable.')
  await capture(page, 'production', 'stage-3-rejected', testInfo.project.name, { fullPage: false })
  await page.getByRole('button', { name: 'Close artifact details' }).click()
  await page.getByRole('checkbox', { name: 'Include system files' }).check()
  await page.locator('.system-row').first().click()
  await expect(page.getByRole('dialog').getByRole('tab')).toHaveText(['Knowledge content', 'Lineage'])
  await expect(page.getByRole('dialog').getByLabel('Update rationale')).toHaveCount(0)
  await expect(page.getByRole('dialog').getByRole('button', { name: /approve|reject/i })).toHaveCount(0)
})

test('PW-INLINE-STYLE-002 keeps Inventory content, rationale, and semantic actions accessible across themes and viewports', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== 'MX-01', 'The named style matrix runs once and covers all required themes and viewports.')
  test.setTimeout(90_000)
  await mkdir(inlineStyleEvidenceRoot, { recursive: true })
  for (const viewport of [
    { id: 'desktop', width: 1440, height: 1000 },
    { id: 'tablet', width: 1024, height: 1000 },
    { id: 'mobile', width: 390, height: 844 },
  ]) {
    for (const theme of ['dark', 'light']) {
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
      const page = await context.newPage()
      await page.addInitScript(selected => localStorage.setItem('qa-knowledge-dashboard-theme', selected), theme)
      const dialog = await openAdvancedSortReview(page)
      await inspectInventoryActionStyles(dialog)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await page.screenshot({
        path: join(inlineStyleEvidenceRoot, `s4-${theme}-${viewport.id}.png`),
        fullPage: true, animations: 'disabled', caret: 'hide', scale: 'css',
      })
      await context.close()
    }
  }
})

const openSyncPage = async page => {
  await openProduction(page)
  await page.getByRole('button', { name: 'Sync', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Synchronize knowledge' })).toBeVisible()
}

const startSyncAndWait = async page => {
  await openSyncPage(page)
  await page.getByRole('button', { name: 'Sync all releases' }).click()
  await expect(page.locator('.sync-run-row')).toHaveCount(1, { timeout: 10_000 })
}

test('PW-SYNC-001 renders a seeded five-run mixed ledger, filters it, and opens truthful legacy/new details', async ({ page }, testInfo) => {
  await seedSyncLedger(fixture.roots.syncRoot)
  await openSyncPage(page)
  await expect(page.getByRole('combobox', { name: 'Release scope' })).toHaveValue('all-releases')
  await expect(page.getByRole('combobox', { name: 'Release scope' }).locator('option')).toHaveText(['All releases', '26.08'])
  await expect(page.getByRole('combobox', { name: 'History scope' })).toHaveValue('all')
  await expect(page.getByRole('combobox', { name: 'History scope' }).locator('option').first()).toHaveText('All scopes')
  await expect(page.locator('.sync-run-row')).toHaveCount(5)
  await page.locator('.sync-run-row').filter({ hasText: 'legacy-all-ledger' }).click()
  await expect(page.locator('.sync-run-detail')).toContainText('PARENT RUN · ALL RELEASES')
  await expect(page.locator('.sync-run-detail')).toContainText('2/2 targets')
  await page.getByRole('combobox', { name: 'History scope' }).selectOption('26.08')
  await expect(page.locator('.sync-run-row')).toHaveCount(2)
  await page.locator('.sync-run-row').filter({ hasText: 'new-release-ledger' }).click()
  await expect(page.locator('.sync-run-detail')).toContainText('PARENT RUN · 26.08')
  await expect(page.locator('.sync-run-detail')).toContainText('1/1 targets')
  await page.getByRole('combobox', { name: 'History scope' }).selectOption('all')
  await expect(page.locator('.sync-run-row')).toHaveCount(5)
  await capture(page, 'production', 'stage-4-sync-ledger', testInfo.project.name)
})

test('PW-SYNC-002 posts the exact all-releases scope and renders separate scope/status pills', async ({ page }, testInfo) => {
  await openSyncPage(page)
  const request = page.waitForRequest('**/api/sync-runs')
  await page.getByRole('button', { name: 'Sync all releases' }).click()
  expect(JSON.parse((await request).postData())).toEqual({ scope: 'all-releases' })
  await expect(page.locator('.sync-run-row')).toHaveCount(1, { timeout: 10_000 })
  await expect(page.locator('.sync-run-row .scope-badge')).toHaveCount(1)
  await expect(page.locator('.sync-run-row .scope-badge + .badge')).toHaveCount(1)
  await expect(page.locator('.sync-run-row')).not.toContainText('0/0 sources')
  await expect(page.locator('.sync-run-row .badge').last()).toHaveText('awaiting-review', { timeout: 10_000 })
  await capture(page, 'production', 'stage-4-sync-complete', testInfo.project.name)
})

test('PW-SYNC-003 posts the exact release scope and stays responsive on mobile', async ({ page }) => {
  await openSyncPage(page)
  await page.getByRole('combobox', { name: 'Release scope' }).selectOption('26.08')
  const request = page.waitForRequest('**/api/sync-runs')
  await page.getByRole('button', { name: 'Sync 26.08' }).click()
  expect(JSON.parse((await request).postData())).toEqual({ scope: 'release', release: '26.08' })
  await expect(page.locator('.sync-run-row .badge').last()).toHaveText('awaiting-review', { timeout: 10_000 })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('PW-SYNC-004 rescans without replacing retained history and supports keyboard focus for both scopes', async ({ page }) => {
  await seedSyncLedger(fixture.roots.syncRoot)
  await openSyncPage(page)
  const releaseScope = page.getByRole('combobox', { name: 'Release scope' })
  const historyScope = page.getByRole('combobox', { name: 'History scope' })
  await releaseScope.focus(); await expect(releaseScope).toBeFocused()
  await historyScope.focus(); await expect(historyScope).toBeFocused()
  await page.getByRole('button', { name: 'Scan again' }).click()
  await expect(page.locator('.notice')).toContainText('without writing knowledge')
  await expect(page.locator('.sync-run-row')).toHaveCount(5)
})

test('PW-SYNC-005 reconnects after reload, retains every legacy item state, and focuses item evidence', async ({ page }) => {
  await seedSyncLedger(fixture.roots.syncRoot)
  await openSyncPage(page)
  await page.locator('.sync-run-row').filter({ hasText: 'legacy-all-ledger' }).click()
  await expect(page.locator('.sync-item-row .badge').filter({ hasText: /^unchanged$/ })).toHaveCount(1)
  await expect(page.locator('.sync-item-row .badge').filter({ hasText: /^changed$/ })).toHaveCount(1)
  await expect(page.locator('.sync-item-row .badge').filter({ hasText: /^conflict$/ })).toHaveCount(1)
  await expect(page.locator('.sync-item-row .badge').filter({ hasText: /^blocked$/ })).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.sync-run-row')).toHaveCount(5)
  await page.locator('.sync-run-row').filter({ hasText: 'legacy-all-ledger' }).click()
  await page.locator('.sync-item-row').filter({ hasText: 'Multi-selection snapshots' }).click()
  const dialog = page.getByRole('dialog', { name: 'Multi-selection snapshots' })
  await expect(dialog).toBeVisible()
  await expect(page.getByRole('button', { name: 'Close sync item details' })).toBeFocused()
  await expect(dialog.getByRole('button', { name: /Retry failed items|Resume interrupted run/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.locator('.sync-run-row').filter({ hasText: 'unknown-ledger' }).click()
  await expect(page.locator('.sync-run-detail').getByRole('button', { name: 'Retry failed items' })).toHaveCount(0)
})

test('PW-SYNC-006 retries an eligible new target and captures mobile scoped history without overflow', async ({ page }, testInfo) => {
  await seedSyncLedger(fixture.roots.syncRoot)
  await openSyncPage(page)
  await page.getByRole('combobox', { name: 'History scope' }).selectOption('26.08')
  await page.locator('.sync-run-row').filter({ hasText: 'new-release-ledger' }).click()
  await page.locator('.sync-item-row').filter({ hasText: 'New target evidence' }).click()
  const detail = page.getByRole('dialog', { name: 'New target evidence' })
  await expect(detail).toContainText('release 26.08 · partial')
  await expect(detail).toContainText('Result state')
  await expect(detail).not.toContainText('undefined')
  await detail.getByRole('button', { name: 'Open exact evidence' }).click()
  const reference = page.getByRole('dialog').last()
  await expect(reference).toContainText('knowledge/runs/sync-all-a193/manifest.json')
  await expect(reference.locator('pre')).toContainText('all-configured-sources')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'New target evidence' }).getByRole('button', { name: 'Retry failed items' }).click()
  await expect(page.locator('.sync-run-row').filter({ hasText: 'new-release-ledger' }).locator('.badge').last()).toHaveText('awaiting-review', { timeout: 10_000 })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await capture(page, 'production', 'stage-4-sync-mobile-scoped-history', testInfo.project.name)
})

const openEvaluations = async page => {
  await openProduction(page)
  await page.getByRole('button', { name: 'Evaluations', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Evaluations', exact: true })).toBeVisible()
}

const openPhase45Dossier = async page => {
  await openEvaluations(page)
  await page.locator('.evaluation-case-row').filter({ hasText: 'XF-BCIN-8211-error-dismiss' }).click()
  return page.getByRole('dialog', { name: 'XF-BCIN-8211-error-dismiss' })
}

test('PW-EVAL-001 shows all suites and exact case inputs at a glance without a dropdown', async ({ page }, testInfo) => {
  await openEvaluations(page)
  await expect(page.locator('.evaluation-suite-card')).toHaveCount(3)
  await expect(page.locator('.evaluation-suite-card')).toContainText(['All retrieval', 'Phase 0', 'Phase 4.5'])
  await expect(page.locator('.evaluation-page')).not.toContainText('Golden plans')
  await expect(page.locator('.evaluation-case-row')).toHaveCount(3)
  const phase45 = page.locator('.evaluation-case-row').filter({ hasText: 'XF-BCIN-8211-error-dismiss' })
  await expect(phase45).toContainText('What should be tested when an inline error can be dismissed')
  await expect(phase45).toContainText('exclude unrelated upload security guidance')
  await expect(phase45).toContainText('knowledge/cross-functional/')
  await expect(page.getByRole('combobox')).toHaveCount(0)
  await capture(page, 'production', 'stage-5-evaluation-table', testInfo.project.name)
})

test('PW-EVAL-002 opens a focused case dossier instead of an inline scroll target', async ({ page }) => {
  const dialog = await openPhase45Dossier(page)
  await expect(dialog).toBeVisible()
  await expect(page.getByRole('button', { name: 'Close evaluation case' })).toBeFocused()
  await expect(page.locator('.app-content')).toHaveAttribute('inert', '')
})

test('PW-EVAL-003 exposes exact query expected result dataset cutoff gates snapshots and result', async ({ page }, testInfo) => {
  const dialog = await openPhase45Dossier(page)
  await expect(dialog).toContainText('What should be tested when an inline error can be dismissed')
  await expect(dialog).toContainText('Return dismissible error recovery')
  await expect(dialog).toContainText('knowledge/cross-functional/')
  await expect(dialog).toContainText('100')
  await expect(dialog).toContainText('recall')
  await expect(dialog).toContainText('Not run')
  await capture(page, 'production', 'stage-5-phase45-dossier', testInfo.project.name, { fullPage: false })
})

test('PW-EVAL-004 renders the required positive as direct source knowledge with no expandable or synthesized rationale', async ({ page }) => {
  const dialog = await openPhase45Dossier(page)
  const source = dialog.locator('.evaluation-source').filter({ hasText: 'xf:error-dismiss' })
  await expect(source).toContainText('knowledge/cross-functional/error-dismiss.md')
  await expect(source.locator('pre')).toContainText('## Pattern')
  await expect(source.locator('pre')).toContainText('## Application')
  await expect(source.locator('pre')).toContainText('## Acceptance')
  await expect(dialog.locator('details')).toHaveCount(0)
  await expect(dialog).not.toContainText(/Evaluation role|Why here|must not be retrieved/)
})

test('PW-EVAL-005 renders upload security only from the exact source knowledge body', async ({ page }, testInfo) => {
  const dialog = await openPhase45Dossier(page)
  const source = dialog.locator('.evaluation-source').filter({ hasText: 'xf:upload-security' })
  await expect(source).toContainText('knowledge/cross-functional/upload-security-recovery.md')
  await expect(source.locator('pre')).toContainText('Reject malicious, unsupported, and oversized payloads')
  await expect(source.locator('pre')).toContainText('Authorization and payload validation are repeated before completion')
  await expect(source.locator('pre')).not.toContainText(/Evaluation role|Why here|current query|irrelevant leakage/i)
  await source.scrollIntoViewIfNeeded()
  await capture(page, 'production', 'stage-5-upload-security-body', testInfo.project.name, { fullPage: false })
})

test('PW-EVAL-006 opens the exact specified evaluation JSON in the shared viewer', async ({ page }, testInfo) => {
  await openPhase45Dossier(page)
  await page.getByRole('button', { name: /Open exact case JSON/ }).click()
  const dialog = page.getByRole('dialog', { name: 'evaluation/phase45.json' })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('pre')).toContainText('"case_id": "XF-BCIN-8211-error-dismiss"')
  await expect(dialog.locator('pre')).toContainText('"negatives"')
  await dialog.locator('.reference-content').scrollIntoViewIfNeeded()
  await capture(page, 'production', 'stage-5-exact-json', testInfo.project.name, { fullPage: false })
})

test('PW-EVAL-007 runs the retrieval-only aggregate and persists current evidence', async ({ page }) => {
  await openEvaluations(page)
  await page.getByRole('button', { name: 'Run All retrieval' }).click()
  await expect(page.locator('.evaluation-job')).toContainText('completed', { timeout: 10_000 })
  const inventory = await page.request.get(`${productionUrl}/api/eval-runs`).then(response => response.json())
  expect(inventory.runs[0]).toMatchObject({ suite: 'retrieval-all', current_retrieval: true, case_count: 2 })
})

test('PW-EVAL-008 focuses inline required validation for a new case draft', async ({ page }) => {
  await openEvaluations(page)
  await page.getByRole('button', { name: 'Add evaluation case' }).click()
  await expect(page.getByRole('textbox', { name: 'Case ID' })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Save inactive draft' })).toBeDisabled()
  const advanced = await page.getByRole('textbox', { name: 'Advanced evaluator JSON' }).inputValue()
  expect(advanced).not.toMatch(/P0-document-object|XF-BCIN-8211-error-dismiss|knowledge:document|xf:error-dismiss/)
})

test('PW-EVAL-009 prefills every governed field when editing as an inactive draft', async ({ page }) => {
  const dialog = await openPhase45Dossier(page)
  await dialog.getByRole('button', { name: 'Edit as draft' }).click()
  await expect(page.getByRole('textbox', { name: 'Case ID' })).toHaveValue('XF-BCIN-8211-error-dismiss')
  await expect(page.getByRole('textbox', { name: 'Case ID' })).toHaveAttribute('readonly', '')
  await expect(page.getByRole('combobox', { name: 'Suite', exact: true })).toBeDisabled()
  await expect(page.getByRole('dialog', { name: 'Edit evaluation case' }).getByText('knowledge/cross-functional/', { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Query' })).toContainText('inline error can be dismissed')
  await expect(page.getByRole('textbox', { name: 'Required positives' })).toHaveValue('xf:error-dismiss')
  await expect(page.getByRole('textbox', { name: 'Hard negatives' })).toHaveValue('xf:upload-security')
})

test('PW-EVAL-010 saves without replay and offers separate governed and draft replay controls', async ({ page }, testInfo) => {
  let replayRequests = 0
  await page.route('**/api/evaluation-replays', async route => {
    if (route.request().method() === 'POST') replayRequests += 1
    await route.continue()
  })
  const dialog = await openPhase45Dossier(page)
  await dialog.getByRole('button', { name: 'Edit as draft' }).click()
  await page.getByRole('textbox', { name: 'Query' }).fill('edited inline error dismissal query')
  await page.getByRole('button', { name: 'Save inactive draft' }).click()
  const saved = page.getByRole('dialog', { name: 'XF-BCIN-8211-error-dismiss' })
  await expect(saved).toContainText('Inactive draft')
  await expect(saved).toContainText('no effective change')
  await expect(saved).toContainText('does not replay automatically')
  await expect(saved.getByRole('button', { name: 'Replay draft' })).toBeVisible()
  await expect(saved.getByRole('button', { name: 'Replay governed case' })).toBeVisible()
  await expect(saved.getByRole('button', { name: 'Propose for review' })).toBeDisabled()
  await expect(saved).not.toContainText(/queued to run|will run automatically/i)
  expect(replayRequests).toBe(0)
  await capture(page, 'production', 'stage-5-evaluation-draft', testInfo.project.name, { fullPage: false })
})

for (const candidate of [
  { id: 'PW-EVAL-011', suite: 'phase0', label: 'Phase 0', caseId: 'P0-new-complete', suiteField: 'required_facets' },
  { id: 'PW-EVAL-012', suite: 'phase45', label: 'Phase 4.5', caseId: 'XF-new-complete', suiteField: 'expected_projection_errors' },
]) {
  test(`${candidate.id} saves a complete inactive ${candidate.label} new-case draft`, async ({ page }) => {
    await openEvaluations(page)
    await page.getByRole('button', { name: 'Add evaluation case' }).click()
    const dialog = page.getByRole('dialog', { name: 'Add evaluation case' })
    await expect(dialog.getByRole('option', { name: 'Golden plans' })).toHaveCount(0)
    await dialog.getByRole('combobox', { name: 'Suite', exact: true }).selectOption(candidate.suite)
    await dialog.getByRole('textbox', { name: 'Case ID' }).fill(candidate.caseId)
    await dialog.getByRole('textbox', { name: 'Query' }).fill(`${candidate.label} complete new-case query`)
    await dialog.getByRole('textbox', { name: 'Expected result' }).fill(`${candidate.label} expected retrieval behavior`)
    await dialog.getByRole('textbox', { name: 'Required positives' }).fill(`${candidate.suite}:positive`)
    await dialog.getByRole('textbox', { name: 'Hard negatives' }).fill(`${candidate.suite}:negative`)
    const advancedField = dialog.getByRole('textbox', { name: 'Advanced evaluator JSON' })
    const advanced = JSON.parse(await advancedField.inputValue())
    await advancedField.fill(JSON.stringify({
      ...advanced,
      evidence_fixture: `${candidate.label} operator fixture`, required_negatives: 'Unrelated evidence must not rank.',
      primary_assertion: 'The required positive is selected.', as_of: '2026-08-05T00:00:00.000Z',
      source_snapshot_id: 'source-new-v1', knowledge_snapshot_id: 'knowledge-new-v1', limit: 10,
      fixtures: [
        { artifact_id: `${candidate.suite}:positive`, label: 'positive', search_text: `${candidate.label} complete new-case query` },
        { artifact_id: `${candidate.suite}:negative`, label: 'negative', search_text: 'unrelated evidence' },
      ],
    }, null, 2))
    await expect(advancedField).toHaveValue(new RegExp(candidate.suiteField))
    await expect(dialog.getByRole('button', { name: 'Save inactive draft' })).toBeEnabled()
    await dialog.getByRole('button', { name: 'Save inactive draft' }).click()

    const saved = page.getByRole('dialog', { name: candidate.caseId })
    await expect(saved).toContainText('Inactive draft')
    await expect(saved).toContainText('does not replay automatically')
    const response = await page.request.get(`${productionUrl}/api/evaluation-drafts`)
    const record = (await response.json()).drafts.find(item => item.case_id === candidate.caseId)
    expect(record).toMatchObject({
      schema_version: 2, kind: 'new', target_suite: candidate.suite,
      enabled: false, application_state: 'not-enabled', completeness: 'complete',
    })
    expect(record.definition).toMatchObject({
      case_id: candidate.caseId, query: `${candidate.label} complete new-case query`,
      evidence_fixture: expect.any(String), required_behavior: expect.any(String),
      positives: expect.any(Array), negatives: expect.any(Array), fixtures: expect.any(Array),
      gates: { recall: expect.any(Number), precision: expect.any(Number), ndcg: expect.any(Number) },
    })
    expect(record.definition).toHaveProperty(candidate.suiteField)
  })
}

test('PW-EVAL-013 saves a governed expected-empty edit with blank required positives', async ({ page }) => {
  await openEvaluations(page)
  await page.locator('.evaluation-case-row').filter({ hasText: 'P0-empty-result' }).click()
  const dossier = page.getByRole('dialog', { name: 'P0-empty-result' })
  await expect(dossier).toContainText('Return an explicit empty result with trace evidence.')
  await dossier.getByRole('button', { name: 'Edit as draft' }).click()

  const draft = page.getByRole('dialog', { name: 'Edit evaluation case' })
  await expect(draft.getByRole('textbox', { name: 'Required positives' })).toHaveValue('')
  await expect(draft.getByRole('textbox', { name: 'Advanced evaluator JSON' })).toHaveValue(/"expected_empty": true/)
  await expect(draft.getByRole('button', { name: 'Save inactive draft' })).toBeEnabled()
  await draft.getByRole('textbox', { name: 'Query' }).fill('edited governed expected-empty query')
  await draft.getByRole('button', { name: 'Save inactive draft' }).click()

  const saved = page.getByRole('dialog', { name: 'P0-empty-result' })
  await expect(saved).toContainText('Inactive draft')
  const response = await page.request.get(`${productionUrl}/api/evaluation-drafts`)
  const record = (await response.json()).drafts.find(item => item.case_id === 'P0-empty-result')
  expect(record).toMatchObject({
    schema_version: 2, kind: 'edit', enabled: false, completeness: 'complete',
    definition: { expected_empty: true, positives: [], query: 'edited governed expected-empty query' },
  })
})

test('PW-EVAL-014 saves a complete new expected-empty case with blank required positives', async ({ page }) => {
  await openEvaluations(page)
  await page.getByRole('button', { name: 'Add evaluation case' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add evaluation case' })
  await dialog.getByRole('combobox', { name: 'Suite', exact: true }).selectOption('phase45')
  await dialog.getByRole('textbox', { name: 'Case ID' }).fill('XF-new-expected-empty')
  await dialog.getByRole('textbox', { name: 'Query' }).fill('valid query with no eligible patterns')
  await dialog.getByRole('textbox', { name: 'Expected result' }).fill('Return an explicit empty result.')
  await dialog.getByRole('textbox', { name: 'Hard negatives' }).fill('xf:empty-candidate')
  const advancedField = dialog.getByRole('textbox', { name: 'Advanced evaluator JSON' })
  const advanced = JSON.parse(await advancedField.inputValue())
  await advancedField.fill(JSON.stringify({
    ...advanced, expected_empty: true, evidence_fixture: 'Expected-empty fixture',
    required_negatives: 'Weak unrelated candidate.', primary_assertion: 'Selected count = 0',
    as_of: '2026-08-06T00:00:00.000Z', source_snapshot_id: 'source-empty-v1',
    knowledge_snapshot_id: 'knowledge-empty-v1', limit: 10,
    fixtures: [{ artifact_id: 'xf:empty-candidate', label: 'negative', search_text: 'empty candidate' }],
  }, null, 2))

  await expect(dialog.getByRole('textbox', { name: 'Required positives' })).toHaveValue('')
  await expect(dialog.getByRole('button', { name: 'Save inactive draft' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Save inactive draft' }).click()

  const saved = page.getByRole('dialog', { name: 'XF-new-expected-empty' })
  await expect(saved).toContainText('Inactive draft')
  const response = await page.request.get(`${productionUrl}/api/evaluation-drafts`)
  const record = (await response.json()).drafts.find(item => item.case_id === 'XF-new-expected-empty')
  expect(record).toMatchObject({
    schema_version: 2, kind: 'new', target_suite: 'phase45', enabled: false, completeness: 'complete',
    definition: { expected_empty: true, positives: [] },
  })
})

test('PW-EVAL-015 replays governed and draft definitions as separate persisted evidence', async ({ page }, testInfo) => {
  const dossier = await openPhase45Dossier(page)
  await expect(dossier.getByRole('button', { name: 'Replay governed case' })).toBeVisible()
  await dossier.getByRole('button', { name: 'Replay governed case' }).click()
  await expect(dossier.locator('.evaluation-replay-result').filter({ hasText: 'Governed definition' })).toContainText('Completed', { timeout: 10_000 })

  await dossier.getByRole('button', { name: 'Edit as draft' }).click()
  await page.getByRole('textbox', { name: 'Query' }).fill('edited replay provenance query')
  await page.getByRole('button', { name: 'Save inactive draft' }).click()
  const lifecycle = page.getByRole('dialog', { name: 'XF-BCIN-8211-error-dismiss' })
  await lifecycle.getByRole('button', { name: 'Replay draft' }).click()
  const draftResult = lifecycle.locator('.evaluation-replay-result').filter({ hasText: 'Draft definition' })
  await expect(draftResult).toContainText('Completed', { timeout: 10_000 })
  await expect(draftResult).toContainText('Phase 4.5')
  await expect(draftResult).toContainText(/sha256:[a-f0-9]{64}/)
  await expect(draftResult).toContainText(/eval-phase45-/)
  await expect(draftResult).toContainText(/Passed|Failed/)

  const jobs = await page.request.get(`${productionUrl}/api/evaluation-replays`).then(response => response.json())
  expect(jobs.jobs.map(job => job.definition_origin).toSorted()).toEqual(['draft', 'governed'])
  expect(jobs.jobs.every(job => (
    job.status === 'completed'
    && typeof job.passed === 'boolean'
    && /^sha256:[a-f0-9]{64}$/.test(job.definition_digest)
  ))).toBe(true)
  await capture(page, 'production', 'stage-3-evaluation-replay-provenance', testInfo.project.name, { fullPage: false })
})

test('PW-EVAL-016 gates promotion then exposes a copyable pending-apply command without claiming Active', async ({ page, browserName }, testInfo) => {
  const readClipboard = await prepareClipboardProbe(page, browserName)
  const dossier = await openPhase45Dossier(page)
  await dossier.getByRole('button', { name: 'Edit as draft' }).click()
  await page.getByRole('textbox', { name: 'Query' }).fill('promotion lifecycle replay query')
  await page.getByRole('button', { name: 'Save inactive draft' }).click()
  const lifecycle = page.getByRole('dialog', { name: 'XF-BCIN-8211-error-dismiss' })
  const propose = lifecycle.getByRole('button', { name: 'Propose for review' })
  await expect(propose).toBeDisabled()
  await expect(lifecycle).toContainText('Run this exact draft before promotion')

  await lifecycle.getByRole('button', { name: 'Replay draft' }).click()
  await expect(lifecycle.locator('.evaluation-replay-result').filter({ hasText: 'Draft definition' })).toContainText('Completed', { timeout: 10_000 })
  await expect(propose).toBeEnabled()
  await propose.click()
  await expect(lifecycle).toContainText('Promotion review')
  await lifecycle.getByRole('button', { name: 'Approve promotion' }).click()
  await expect(lifecycle).toContainText('Awaiting apply')
  await expect(lifecycle).toContainText('Approval records pending apply; it does not change the governed corpus.')
  const command = lifecycle.locator('.evaluation-apply-command code')
  await expect(command).toContainText('apply-evaluation-promotion.mjs')
  await expect(command).toContainText(`--state-root '${fixture.roots.stateRoot}'`)
  await expect(command).toContainText("--repo-root '/absolute/non-protected-feature-worktree'")
  await lifecycle.getByRole('button', { name: 'Copy apply command' }).click()
  await expect(lifecycle.getByRole('status')).toContainText('Apply command copied.')
  expect(await readClipboard()).toBe(await command.textContent())
  await expect(lifecycle).not.toContainText('Authoritative governed digest observed')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(await lifecycle.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  await capture(page, 'production', 'stage-5-promotion-awaiting-apply', testInfo.project.name, { fullPage: false })
})

test('PW-EVAL-017 preserves replay API errors and keyboard focus without fabricating evidence', async ({ page }) => {
  let releaseReplay
  await page.route('**/api/evaluation-replays', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    await new Promise(resolve => { releaseReplay = resolve })
    return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Replay service unavailable' }) })
  })
  const dialog = await openPhase45Dossier(page)
  const replay = dialog.getByRole('button', { name: 'Replay governed case' })
  await replay.focus()
  await page.keyboard.press('Enter')
  await expect(replay).toBeDisabled()
  releaseReplay()
  await expect(dialog.getByRole('alert')).toContainText('Replay service unavailable')
  await expect(replay).toBeFocused()
  await expect(dialog.locator('.evaluation-replay-result')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.evaluation-case-row').filter({ hasText: 'XF-BCIN-8211-error-dismiss' })).toBeFocused()
})

test('PW-EVAL-018 keeps lifecycle and editor within a 390px viewport in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  for (const theme of ['dark', 'light']) {
    await page.goto(productionUrl)
    await expect(page.locator('#knowledge-ops-console[data-design-contract="knowledge-ops-console"]')).toBeVisible()
    await page.getByRole('button', { name: 'Evaluations', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Evaluations', exact: true })).toBeVisible()
    const current = await page.locator('html').getAttribute('data-theme')
    if (current !== theme) await page.getByRole('button', { name: `Switch to ${theme} theme` }).click()
    await page.locator('.evaluation-case-row').filter({ hasText: 'XF-BCIN-8211-error-dismiss' }).click()
    const lifecycle = page.getByRole('dialog', { name: 'XF-BCIN-8211-error-dismiss' })
    expect(await lifecycle.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await lifecycle.getByRole('button', { name: 'Edit as draft' }).click()
    const editor = page.getByRole('dialog', { name: 'Edit evaluation case' })
    await expect(editor.getByRole('textbox', { name: 'Advanced evaluator JSON' })).toBeVisible()
    expect(await editor.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.keyboard.press('Escape')
  }
})

test('PW-EVAL-019 ignores a replay completion after its lifecycle modal is replaced', async ({ page }) => {
  let releaseReplay
  let markStarted
  const started = new Promise(resolve => { markStarted = resolve })
  await page.route('**/api/evaluation-replays', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    markStarted()
    await new Promise(resolve => { releaseReplay = resolve })
    return route.continue()
  })
  const first = await openPhase45Dossier(page)
  await first.getByRole('button', { name: 'Replay governed case' }).click()
  await started
  await page.keyboard.press('Escape')
  await page.locator('.evaluation-case-row').filter({ hasText: 'P0-empty-result' }).click()
  const replacement = page.getByRole('dialog', { name: 'P0-empty-result' })
  await expect(replacement).toBeVisible()
  const response = page.waitForResponse(value => value.url().endsWith('/api/evaluation-replays') && value.request().method() === 'POST')
  releaseReplay()
  await response
  await production.waitForIdle()
  await expect(replacement).toBeVisible()
  await expect(replacement).not.toContainText('XF-BCIN-8211-error-dismiss')
})

test('PW-EVAL-020 revises a changes-requested draft into a linked latest successor', async ({ page }) => {
  const dossier = await openPhase45Dossier(page)
  await dossier.getByRole('button', { name: 'Edit as draft' }).click()
  await page.getByRole('textbox', { name: 'Query' }).fill('review predecessor query')
  await page.getByRole('button', { name: 'Save inactive draft' }).click()

  const lifecycle = page.getByRole('dialog', { name: 'XF-BCIN-8211-error-dismiss' })
  await lifecycle.getByRole('button', { name: 'Replay draft' }).click()
  await expect(lifecycle.locator('.evaluation-replay-result').filter({ hasText: 'Draft definition' })).toContainText('Completed', { timeout: 10_000 })
  await lifecycle.getByRole('button', { name: 'Propose for review' }).click()
  await lifecycle.getByRole('textbox', { name: 'Review reason' }).fill('Strengthen the recovery wording.')
  await lifecycle.getByRole('button', { name: 'Request changes' }).click()

  await expect(lifecycle).toContainText('Changes requested')
  await lifecycle.getByRole('button', { name: 'Revise draft' }).click()
  const editor = page.getByRole('dialog', { name: 'Revise evaluation draft' })
  await expect(editor.getByRole('textbox', { name: 'Query' })).toHaveValue('review predecessor query')
  await expect(editor.getByRole('textbox', { name: 'Case ID' })).toHaveAttribute('readonly', '')
  await expect(editor.getByRole('combobox', { name: 'Suite', exact: true })).toBeDisabled()
  await editor.getByRole('textbox', { name: 'Query' }).fill('review successor query')
  await editor.getByRole('button', { name: 'Save inactive draft' }).click()

  await expect(editor).toBeHidden()
  await expect.poll(async () => {
    const response = await page.request.get(`${productionUrl}/api/evaluation-drafts`).then(value => value.json())
    const revisions = response.drafts.filter(item => item.case_id === 'XF-BCIN-8211-error-dismiss')
    return {
      count: revisions.length,
      predecessorLatest: revisions.find(item => item.definition.query === 'review predecessor query')?.is_latest,
      successorLatest: revisions.find(item => item.definition.query === 'review successor query')?.is_latest,
    }
  }).toEqual({ count: 2, predecessorLatest: false, successorLatest: true })
  const records = await page.request.get(`${productionUrl}/api/evaluation-drafts`).then(response => response.json())
  const revisions = records.drafts.filter(item => item.case_id === 'XF-BCIN-8211-error-dismiss')
  const predecessor = revisions.find(item => item.definition.query === 'review predecessor query')
  const successor = revisions.find(item => item.definition.query === 'review successor query')
  expect(predecessor).toMatchObject({ is_latest: false })
  expect(successor).toMatchObject({ is_latest: true, supersedes_draft_id: predecessor.draft_id })
  await expect(page.getByRole('dialog', { name: 'XF-BCIN-8211-error-dismiss' })).toContainText(successor.draft_id)
})

test('PW-EVAL-021 preserves an immediate mobile query edit through the draft POST', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const nativeFrame = window.requestAnimationFrame.bind(window)
    const callbacks = []
    let held = false
    window.__testFocusFrame = {
      hold: () => { held = true },
      flush: () => {
        held = false
        callbacks.splice(0).forEach(callback => callback(performance.now()))
      },
    }
    window.requestAnimationFrame = callback => held ? callbacks.push(callback) : nativeFrame(callback)
  })
  let postedDraft
  await page.route('**/api/evaluation-drafts', async route => {
    if (route.request().method() === 'POST') postedDraft = route.request().postDataJSON()
    await route.continue()
  })
  const dossier = await openPhase45Dossier(page)
  await page.evaluate(() => window.__testFocusFrame.hold())
  await dossier.getByRole('button', { name: 'Edit as draft' }).click()
  const editor = page.getByRole('dialog', { name: 'Edit evaluation case' })
  const query = editor.getByRole('textbox', { name: 'Query' })

  await query.click()
  await page.evaluate(() => window.__testFocusFrame.flush())
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A')
  await page.keyboard.type('immediate mobile query edit')
  await expect(query).toHaveValue('immediate mobile query edit')
  await editor.getByRole('button', { name: 'Save inactive draft' }).click()

  await expect.poll(() => postedDraft?.definition?.query).toBe('immediate mobile query edit')
})

const openRetrieval = async page => {
  await openProduction(page)
  await page.getByRole('button', { name: 'Retrieval lab', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Retrieval lab' })).toBeVisible()
}

const searchRetrieval = async (page, query = 'recoverable error retry') => {
  await openRetrieval(page)
  await page.getByRole('textbox', { name: 'Ask the knowledge inventory' }).fill(query)
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  await expect(page.locator('.retrieval-result')).not.toHaveCount(0)
}

test('PW-RET-001 accepts any operator query and returns ranked inventory instead of a case dropdown', async ({ page }, testInfo) => {
  await searchRetrieval(page)
  await expect(page.locator('.retrieval-result').first()).toContainText('Dismissible error recovery')
  await expect(page.locator('.retrieval-result').first()).toContainText('score')
  await expect(page.getByText(/Case ID|Evaluation run/)).toHaveCount(0)
  await capture(page, 'production', 'stage-6-retrieval-results', testInfo.project.name)
})

test('PW-RET-002 never leaks pending update rejected or system records', async ({ page }) => {
  await searchRetrieval(page, 'retry upload sync manifest')
  const results = page.locator('.retrieval-results')
  await expect(results).toContainText('Dismissible error recovery')
  await expect(results).not.toContainText(/Upload recovery proposal|Synchronization recovery|Legacy upload behavior|All-source sync manifest/)
})

test('PW-RET-003 explains field matches and reuses exact artifact and reference windows', async ({ page }) => {
  await searchRetrieval(page)
  const first = page.locator('.retrieval-result').first()
  await expect(first.locator('.match-chip')).toContainText(['title recoverable, error', 'tags error', 'body recoverable, error, retry'])
  await first.getByRole('button', { name: 'Open details' }).click()
  await expect(page.getByRole('dialog')).toContainText('KNOWLEDGE ARTIFACT')
  await page.getByRole('tab', { name: 'Lineage' }).click()
  await page.getByRole('button', { name: /Open exact reference/ }).click()
  await expect(page.getByRole('dialog').locator('pre')).toContainText('Dismissible error recovery')
})

test('PW-RET-004 keeps arbitrary query and deterministic order on mobile-sized workflows', async ({ page }) => {
  await searchRetrieval(page, 'saved copy prompt filter')
  await expect(page.getByRole('textbox', { name: 'Ask the knowledge inventory' })).toHaveValue('saved copy prompt filter')
  await expect(page.locator('.retrieval-result').first()).toContainText('Save As preserves execution and panel layout')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('PW-FEED-001 opens feedback focused on a required explanation with query and result context', async ({ page }) => {
  await searchRetrieval(page)
  await page.locator('.retrieval-result').first().getByRole('button', { name: 'Give feedback' }).click()
  const dialog = page.getByRole('dialog', { name: 'Dismissed recoverable errors must clear loading state' })
  await expect(dialog).toContainText('recoverable error retry')
  await expect(dialog).toContainText('xf:error-dismiss')
  await expect(page.getByRole('textbox', { name: 'Required feedback' })).toBeFocused()
})

test('PW-FEED-002 rejects whitespace feedback inline and clears the error on input', async ({ page }, testInfo) => {
  await searchRetrieval(page)
  await page.locator('.retrieval-result').first().getByRole('button', { name: 'Give feedback' }).click()
  const field = page.getByRole('textbox', { name: 'Required feedback' })
  await field.fill('   ')
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(field).toBeFocused()
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('alert')).toContainText('required')
  await capture(page, 'production', 'stage-6-feedback-validation', testInfo.project.name, { fullPage: false })
  await field.fill('Expected session filtering first.')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('PW-FEED-003 records append-only feedback without changing ranked results', async ({ page }, testInfo) => {
  await searchRetrieval(page)
  const before = await page.locator('.retrieval-result').allTextContents()
  await page.locator('.retrieval-result').first().getByRole('button', { name: 'Give feedback' }).click()
  await page.getByRole('textbox', { name: 'Required feedback' }).fill('Expected session filtering first.')
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ranking unchanged' })
  await expect(dialog).toContainText('did not edit knowledge')
  await capture(page, 'production', 'stage-6-feedback-success', testInfo.project.name, { fullPage: false })
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  await expect(page.locator('.retrieval-result')).toHaveText(before)
})

test('PW-ACT-001 consolidates review sync evaluation and feedback chronologically with retractions preserved', async ({ page }, testInfo) => {
  await openProduction(page)
  const apiHeaders = { 'content-type': 'application/json', origin: productionUrl }
  const apiGet = path => page.request.get(`${productionUrl}${path}`)
  const apiPost = (path, data) => page.request.post(`${productionUrl}${path}`, { headers: apiHeaders, data })
  const inventory = (await (await apiGet('/api/artifacts')).json()).artifacts
  const candidates = inventory.filter(item => item.status === 'needs-review')
  const proposal = candidates[0]
  const rejection = candidates[1]
  const review = async (item, action, reason = '') => {
    const preview = await (await apiGet(`/api/artifacts/${encodeURIComponent(item.artifact_id)}/preview`)).json()
    const response = await apiPost(`/api/artifacts/${encodeURIComponent(item.artifact_id)}/reviews`, { action, reviewer: 'journey-operator', reason, expected_digest: preview.digest })
    expect(response.ok()).toBe(true)
  }
  await review(proposal, 'request-changes', 'Clarify the reusable invariant.')
  await review(proposal, 'retract-change-request', 'The requested clarification is complete.')
  await review(proposal, 'approve', 'The evidence is ready for processing.')
  await review(rejection, 'reject', 'The candidate is not reusable.')
  const sync = await (await apiPost('/api/sync-runs', { scope: 'all-releases' })).json()
  await expect.poll(async () => (await (await apiGet(`/api/sync-runs/${sync.run_id}`)).json()).status).toBe('awaiting-review')
  const evaluation = await (await apiPost('/api/evaluation-jobs', { suite: 'phase0' })).json()
  await expect.poll(async () => (await (await apiGet(`/api/evaluation-jobs/${evaluation.run_id}`)).json()).status).toBe('completed')
  await page.getByRole('button', { name: 'Retrieval lab', exact: true }).click()
  await page.getByRole('textbox', { name: 'Ask the knowledge inventory' }).fill('recoverable error retry')
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  await page.locator('.retrieval-result').first().getByRole('button', { name: 'Give feedback' }).click()
  await page.getByRole('textbox', { name: 'Required feedback' }).fill('Expected session filtering first.')
  await page.getByRole('button', { name: 'Submit feedback' }).click()
  await expect(page.getByRole('dialog', { name: 'Ranking unchanged' })).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Activity', exact: true }).click()
  const types = await page.locator('.activity-event').evaluateAll(rows => rows.map(row => row.dataset.eventType))
  for (const type of ['review.change-requested', 'review.change-request.retracted', 'review.approved', 'review.rejected', 'sync.started', 'sync.completed', 'evaluation.queued', 'evaluation.completed', 'retrieval.feedback']) expect(types).toContain(type)
  expect(types.indexOf('review.change-requested')).toBeLessThan(types.indexOf('review.change-request.retracted'))
  expect(types.indexOf('sync.started')).toBeLessThan(types.indexOf('sync.completed'))
  expect(types.indexOf('evaluation.queued')).toBeLessThan(types.indexOf('evaluation.completed'))
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
  await capture(page, 'production', 'stage-6-unified-activity', testInfo.project.name)
})

const seriousAxeViolations = async page => (await new AxeBuilder({ page }).analyze()).violations.filter(item => ['serious', 'critical'].includes(item.impact))
const assertNoHorizontalOverflow = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

test('PW-A11Y-001 has zero serious or critical axe violations across all six destinations', async ({ page }) => {
  await openProduction(page)
  for (const destination of destinations) {
    await page.getByRole('button', { name: destination, exact: true }).click()
    expect(await seriousAxeViolations(page), destination).toEqual([])
  }
})

test('PW-A11Y-002 supports keyboard-only destination and modal focus ownership', async ({ page }) => {
  await openProduction(page)
  await page.getByRole('button', { name: 'Help', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Close help' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByRole('button', { name: 'Got it' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Close help' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeFocused()
})

test('PW-A11Y-003 preserves visible controls and focus in forced-colors mode', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await openProduction(page)
  const search = page.getByRole('searchbox', { name: 'Search inventory' })
  await search.focus()
  await expect(search).toBeFocused()
  await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Inventory', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('PW-A11Y-004 honors reduced motion and keeps focused feedback free of serious axe violations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await searchRetrieval(page)
  await page.locator('.retrieval-result').first().getByRole('button', { name: 'Give feedback' }).click()
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
  expect(await seriousAxeViolations(page)).toEqual([])
})

test('PW-RESP-001 keeps all six destinations inside the body at the current viewport', async ({ page }) => {
  await openProduction(page)
  for (const destination of destinations) {
    await page.getByRole('button', { name: destination, exact: true }).click()
    await assertNoHorizontalOverflow(page)
  }
})

test('PW-RESP-002 survives portrait-to-landscape rotation with modal actions reachable', async ({ page }) => {
  await openProduction(page)
  await page.locator('.inventory-row').first().click()
  await page.setViewportSize({ width: 844, height: 390 })
  await assertNoHorizontalOverflow(page)
  const dialog = page.getByRole('dialog')
  const box = await dialog.boundingBox()
  expect(box.width).toBeLessThanOrEqual(844)
  expect(box.height).toBeLessThanOrEqual(390)
  await expect(page.getByRole('button', { name: 'Close artifact details' })).toBeVisible()
})

test('PW-RESP-003 confines long JSON and source content to internal modal scrolling', async ({ page }) => {
  await openEvaluations(page)
  await page.locator('.evaluation-case-row').filter({ hasText: 'XF-BCIN-8211-error-dismiss' }).click()
  const dialog = page.getByRole('dialog')
  expect(await dialog.evaluate(node => node.scrollHeight >= node.clientHeight)).toBe(true)
  await assertNoHorizontalOverflow(page)
  await expect(dialog.getByRole('button', { name: 'Edit as draft' })).toBeVisible()
})

test('PW-RESP-004 keeps inline review content bounded, labelled, and keyboard-visible', async ({ page }) => {
  await openProduction(page)
  await page.getByRole('button', { name: 'Review Center', exact: true }).click()
  await page.locator('#review-center-status').selectOption('Needs review')
  const row = page.locator('.review-center-row').filter({ has: page.getByText('proposal:advanced-sort', { exact: true }) })
  await row.getByRole('button', { name: 'Show knowledge content' }).click()

  const preview = row.locator('.inline-preview-content')
  await expect(preview).toBeVisible()
  const previewLayout = await preview.evaluate(node => ({
    maximum: Number.parseFloat(getComputedStyle(node.matches('.markdown-preview') ? node : node.querySelector('pre')).maxHeight),
    overflow: getComputedStyle(node.matches('.markdown-preview') ? node : node.querySelector('pre')).overflowY,
  }))
  expect(previewLayout.overflow).toBe('auto')
  expect(previewLayout.maximum).toBeLessThanOrEqual(448)

  const rationale = row.getByLabel('Update rationale')
  await rationale.focus()
  await expect(rationale).toBeFocused()
  expect(await row.locator('.review-row-actions label').evaluate(node => getComputedStyle(node, '::after').content)).toContain('Add a rationale')
  await page.setViewportSize({ width: 390, height: 844 })
  await assertNoHorizontalOverflow(page)
  await expect(row.locator('[data-label]').first()).toHaveAttribute('data-label', 'File name')
  expect(await row.locator('[data-label]').first().evaluate(node => getComputedStyle(node, '::before').content)).not.toBe('none')
  expect(await rationale.evaluate(node => Number.parseFloat(getComputedStyle(node).minHeight))).toBeGreaterThanOrEqual(44)
})

test('PW-ERR-001 keeps Retrieval context visible while a delayed API response is pending', async ({ page }) => {
  await page.route('**/api/retrieval-lab', async route => { await new Promise(resolve => setTimeout(resolve, 250)); await route.continue() })
  await openRetrieval(page)
  const query = page.getByRole('textbox', { name: 'Ask the knowledge inventory' })
  await query.fill('recoverable error retry')
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click({ noWaitAfter: true })
  await expect(page.getByRole('heading', { name: 'Retrieval lab' })).toBeVisible()
  await expect(query).toHaveValue('recoverable error retry')
  await expect(page.locator('.retrieval-result')).toHaveCount(1)
})

test('PW-ERR-002 preserves query and destination when retrieval fails', async ({ page }) => {
  await page.route('**/api/retrieval-lab', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Fixture retrieval unavailable' }) }))
  await openRetrieval(page)
  const query = page.getByRole('textbox', { name: 'Ask the knowledge inventory' })
  await query.fill('recoverable error retry')
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  await expect(page.locator('.error')).toContainText('Fixture retrieval unavailable')
  await expect(query).toHaveValue('recoverable error retry')
  await expect(page.getByRole('button', { name: 'Retrieval lab', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('PW-SEC-001 rejects traversal and unknown exact-reference identifiers', async ({ request }) => {
  for (const id of ['ref:../../etc/passwd', 'ref:unknown', '../manifest']) {
    const response = await request.get(`${productionUrl}/api/references/${encodeURIComponent(id)}`)
    expect(response.status()).toBe(404)
  }
})

test('PW-SEC-002 rejects direct governance mutations for system and non-governable files', async ({ page }) => {
  const headers = { 'content-type': 'application/json', origin: productionUrl }
  const artifacts = (await (await page.request.get(`${productionUrl}/api/artifacts?include_system=true`)).json()).artifacts
  const candidates = [artifacts.find(value => value.category === 'system'), artifacts.find(value => !value.governable && value.category !== 'system')]
  expect(candidates.every(Boolean)).toBe(true)
  for (const item of candidates) {
    const preview = await (await page.request.get(`${productionUrl}/api/artifacts/${encodeURIComponent(item.artifact_id)}/preview`)).json()
    const response = await page.request.post(`${productionUrl}/api/artifacts/${encodeURIComponent(item.artifact_id)}/reviews`, { headers, data: { action: 'approve', reviewer: 'security-test', reason: '', expected_digest: preview.digest } })
    expect(response.status()).toBe(400)
  }
})

test('PW-DIAG-001 completes primary read-only flows without console request or page errors', async ({ page }) => {
  const diagnostics = []
  page.on('console', message => { if (message.type() === 'error') diagnostics.push(`console:${message.text()}`) })
  page.on('pageerror', error => diagnostics.push(`page:${error.message}`))
  page.on('requestfailed', request => diagnostics.push(`request:${request.url()}`))
  await openProduction(page)
  await page.getByRole('button', { name: 'Evaluations', exact: true }).click()
  await page.locator('.evaluation-case-row').first().click()
  await page.getByRole('button', { name: 'Close evaluation case' }).click()
  await page.getByRole('button', { name: 'Retrieval lab', exact: true }).click()
  await page.getByRole('textbox', { name: 'Ask the knowledge inventory' }).fill('recoverable error retry')
  await page.getByRole('button', { name: 'Retrieve knowledge' }).click()
  expect(diagnostics).toEqual([])
})
