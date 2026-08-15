import { chromium, expect, test } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../server.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCREEN_DIR = join(HERE, '../../../output/playwright/error-dashboard-wiki-finalization/s3')
const SKILL = 'qa-plan-orchestrator'
const COMPILED = Object.freeze({
  feature: 'BCIN-WIKI1',
  runId: '20260813T120000Z-c0mp1led',
})
const PENDING = Object.freeze({
  feature: 'BCIN-WIKI2',
  runId: '20260813T120000Z-pend1ng0',
})
const FAILED = Object.freeze({
  feature: 'BCIN-WIKI3',
  runId: '20260813T120000Z-fa1led01',
})
const ARTICLE = [
  '---',
  'title: Library SQL View Save Plan Recovery',
  '---',
  '',
  '# Library SQL View Save Plan Recovery',
  '',
  '- Restore the pending compiler output',
  '- Persist the run-local snapshot',
  '',
].join('\n')
const ARTICLE_SHA = createHash('sha256').update(ARTICLE).digest('hex')

test.use({ launchOptions: { executablePath: chromium.executablePath() } })

let server
let baseUrl
let mainRoot
const consoleErrors = []

const seedRun = (root, { feature, runId, wiki }) => {
  const runDir = join(root, 'output', SKILL, feature, 'runs', runId)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', `wiki_article_${feature}.md`), ARTICLE, 'utf8')
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: runId,
    version_at_start: '0.16.45.0',
    started_at: '2026-08-13T12:00:00.000Z',
    wiki_generation: wiki,
  }), 'utf8')
  writeFileSync(join(runDir, 'trace.jsonl'), [
    { kind: 'stage', stage: 'phase7', attempt: 1, lifecycle: 'open', ts: '2026-08-13T12:00:00.000Z' },
    { kind: 'stage', stage: 'phase7', attempt: 1, lifecycle: 'close', ts: '2026-08-13T12:01:00.000Z' },
  ].map((row) => JSON.stringify(row)).join('\n') + '\n', 'utf8')
  writeFileSync(join(runDir, 'cost_events.jsonl'), [
    { kind: 'start', stage: 'phase7', attempt: 1, timestamp: '2026-08-13T12:00:00.000Z', lifecycle: 'open' },
    { kind: 'end', stage: 'phase7', attempt: 1, timestamp: '2026-08-13T12:01:00.000Z', lifecycle: 'close' },
  ].map((row) => JSON.stringify(row)).join('\n') + '\n', 'utf8')
}

const openPhase7 = async (page, { feature, runId }) => {
  await page.goto(`${baseUrl}/#${SKILL}/${feature}/${runId}`)
  const phase = page.locator('.ph[data-stage="phase7"]')
  await expect(phase).toBeVisible()
  await phase.evaluate((node) => node.classList.add('open'))
  await expect(phase).toHaveClass(/open/)
  return phase.locator('.wiki-generation')
}

const isBenign404 = (url) => /\/favicon\.ico(?:\?|$)/i.test(url)

const overflowOf = async (page, selector) => page.evaluate((target) => {
  const node = target === 'document' ? document.documentElement : document.querySelector(target)
  return { scrollWidth: node.scrollWidth, clientWidth: node.clientWidth }
}, selector)

test.beforeAll(async () => {
  mainRoot = mkdtempSync(join(tmpdir(), 'run-dashboard-wiki-browser-'))
  seedRun(mainRoot, {
    ...COMPILED,
    wiki: {
      status: 'compiled',
      article_title: 'Library SQL View Save Plan Recovery',
      article_sha256: ARTICLE_SHA,
      article_snapshot_path: `context/wiki_article_${COMPILED.feature}.md`,
      canonical_article_path: '/repo/knowledge/operational/library-sql-view-save-plan-recovery-BCIN-WIKI1.md',
    },
  })
  seedRun(mainRoot, { ...PENDING, wiki: { status: 'pending' } })
  seedRun(mainRoot, {
    ...FAILED,
    wiki: {
      status: 'failed',
      reason: 'node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase7 BCIN-WIKI3 <runDir>',
      error: 'Request failed config={"headers":{"Authorization":"Bearer SENTINEL_APP_SECRET"}}',
    },
  })
  server = startServer({ mainRoot, port: 0, floor: null })
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
  mkdirSync(SCREEN_DIR, { recursive: true })
})

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (mainRoot) rmSync(mainRoot, { recursive: true, force: true })
})

test.beforeEach(({ page }) => {
  consoleErrors.length = 0
  page.on('pageerror', (error) => consoleErrors.push(String(error)))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    // Chromium reports favicon misses without the URL; unexpected 404s are
    // still caught via the response listener below.
    if (/Failed to load resource: the server responded with a status of 404/.test(text)) return
    consoleErrors.push(text)
  })
  page.on('response', (response) => {
    if (response.status() !== 404 || isBenign404(response.url())) return
    consoleErrors.push(`HTTP 404 ${response.url()}`)
  })
})

test.afterEach(() => {
  expect(consoleErrors, consoleErrors.join('\n')).toEqual([])
})

test('compiled wiki opens rendered and raw through the confined artifact viewer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const block = await openPhase7(page, COMPILED)
  await expect(block).toContainText('compiled')
  await expect(block).toContainText('Library SQL View Save Plan Recovery')
  await expect(block).toContainText(ARTICLE_SHA)
  await block.getByText('View generated article').click()

  const rendered = page.locator('#L3 .markdown-rendered')
  await expect(rendered.locator('h1')).toHaveText('Library SQL View Save Plan Recovery')
  await expect(rendered.locator('li')).toHaveText([
    'Restore the pending compiler output',
    'Persist the run-local snapshot',
  ])
  await page.getByRole('button', { name: 'Show raw Markdown' }).click()
  await expect(page.locator('#L3 .markdown-raw')).toHaveText(ARTICLE)
  await page.screenshot({ path: join(SCREEN_DIR, 'wiki-compiled-desktop.png'), fullPage: true })
})

test('pending wiki names the unconsumed compiler output and has no broken link', async ({ page }) => {
  const block = await openPhase7(page, PENDING)
  await expect(block).toContainText('pending')
  await expect(block).toContainText('compiler output has not yet been consumed')
  await expect(block.locator('a')).toHaveCount(0)
})

test('failed wiki shows the retry instruction without secret-bearing text', async ({ page }) => {
  const block = await openPhase7(page, FAILED)
  await expect(block).toContainText('failed')
  await expect(block).toContainText('Retry: node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase7 BCIN-WIKI3')
  await expect(block).not.toContainText('SENTINEL_APP_SECRET')
  await expect(block).not.toContainText('Authorization')
  await expect(block).not.toContainText('config=')
  await expect(block.locator('a')).toHaveCount(0)
})

test('compiled wiki card stays inside desktop and 390x844 viewports', async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    const block = await openPhase7(page, COMPILED)
    await expect(block).toBeVisible()
    const wiki = await overflowOf(page, '.ph.open .wiki-generation')
    const phase = await overflowOf(page, '.ph[data-stage="phase7"]')
    expect(wiki.scrollWidth, `wiki block overflows at ${viewport.width}`).toBeLessThanOrEqual(wiki.clientWidth)
    expect(phase.scrollWidth, `phase 7 card overflows at ${viewport.width}`).toBeLessThanOrEqual(phase.clientWidth)
    if (viewport.width === 390) {
      await page.screenshot({ path: join(SCREEN_DIR, 'wiki-compiled-mobile.png'), fullPage: true })
    }
  }
})
