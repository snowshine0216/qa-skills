import { chromium, expect, test } from '@playwright/test'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../server.mjs'
import {
  expectDispositions, expectNoClip, gotoRun, laterThan, openPhase, RUNS, SCREEN_DIR, screenPath, seedV2BrowserRuns,
} from './qaWdioAuthorV2/browser.mjs'
import {
  FEEDBACK_SHA256, PRIOR_PURPOSE, PROCEDURE_ACTION, PROCEDURE_EXPECTED,
} from './qaWdioAuthorV2/revision.mjs'

const EVIDENCE_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../docs/evidence/qa-wdio-author-actionable-plans/s5/dashboard',
)

test.use({ launchOptions: { executablePath: chromium.executablePath() } })

let server
let baseUrl
let mainRoot

const phaseRow = (page, stage) => page.locator(`.ph[data-stage="${stage}"]`)
const headline = (page) => page.locator('#L2 .callout').filter({ has: page.locator('.tag') }).first()

test.beforeAll(async () => {
  mainRoot = mkdtempSync(join(tmpdir(), 'run-dashboard-wdio-v2-'))
  seedV2BrowserRuns(mainRoot)
  mkdirSync(SCREEN_DIR, { recursive: true })
  server = startServer({ mainRoot, port: 0, floor: null })
  await new Promise((resolve) => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

test.afterAll(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  if (mainRoot) rmSync(mainRoot, { recursive: true, force: true })
})

test('paused planner run shows one unmeasured analyze call at desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoRun(page, baseUrl, RUNS.planner)
  await expect(page.locator('.ph[data-stage]')).toHaveCount(11)
  await expect(phaseRow(page, 'analyze')).toHaveAttribute('data-disposition', 'paused')
  await expect(phaseRow(page, 'analyze')).toContainText('paused')
  await expectDispositions(page, laterThan('analyze'), 'not_run')
  const analyze = await openPhase(page, 'analyze')
  await expect(analyze.getByRole('heading', { name: 'agent calls' })).toBeVisible()
  await expect(analyze.locator('.blk').filter({ hasText: 'agent calls' }).locator('tbody tr')).toHaveCount(1)
  await expect(analyze).toContainText('tokens unmeasured')
  await expect(analyze).toContainText('unmeasured')
  await expect(analyze).not.toContainText('0 tokens')
  await expect(analyze).toContainText(/automation_contract\.draft\.json\.prompt\.txt|receipt.?required/i)
  await expect(headline(page)).toContainText('USD unavailable')
  await expect(headline(page)).not.toContainText('$0.00')
  await page.screenshot({ path: screenPath('paused-desktop.png'), fullPage: true })
})

test('finalized run shows mixed 1550 tokens and estimated USD on desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoRun(page, baseUrl, RUNS.final)
  await expect(page.locator('.ph[data-stage]')).toHaveCount(11)
  const dispositions = await page.locator('.ph[data-stage]').evaluateAll(
    (nodes) => nodes.map((node) => node.getAttribute('data-disposition')),
  )
  expect(dispositions.every((value) => value.startsWith('closed'))).toBe(true)
  await expect(page.locator('#L2')).toContainText('2 llm calls')
  await expect(headline(page)).toContainText(/1,550 tokens · mixed|1550 tokens · mixed/)
  await expect(headline(page)).toContainText('$0.03 · estimated')
  await expect(headline(page)).not.toContainText('$0.00')
  await expectNoClip(page, 1440)
  await page.screenshot({ path: screenPath('finalized-desktop.png'), fullPage: true })

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('heading', { name: RUNS.final, exact: true })).toBeVisible()
  await expect(headline(page)).toContainText(/1,550 tokens · mixed|1550 tokens · mixed/)
  await expect(headline(page)).toContainText('$0.03 · estimated')
  await expectNoClip(page, 390)
  await page.screenshot({ path: screenPath('finalized-mobile.png'), fullPage: true })
})

test('halted plan leaves later stages not_run', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoRun(page, baseUrl, RUNS.halted)
  await expect(phaseRow(page, 'plan')).toHaveAttribute('data-disposition', 'halted')
  await expect(phaseRow(page, 'plan')).toContainText('halted')
  await expectDispositions(page, laterThan('plan'), 'not_run')
  await page.screenshot({ path: screenPath('halted-desktop.png'), fullPage: true })
})

test('failed local_run shows the recorded error', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoRun(page, baseUrl, RUNS.failed)
  await expect(phaseRow(page, 'local_run')).toHaveAttribute('data-disposition', 'failed')
  const localRun = await openPhase(page, 'local_run')
  await expect(localRun).toContainText('missing green prefix')
  await expectDispositions(page, laterThan('local_run'), 'not_run')
  await page.screenshot({ path: screenPath('failed-desktop.png'), fullPage: true })
})

test('author-paused run shows a dispatched author-wdio call', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoRun(page, baseUrl, RUNS.author)
  await expect(phaseRow(page, 'author')).toHaveAttribute('data-disposition', 'paused')
  const author = await openPhase(page, 'author')
  await expect(author).toContainText('author-wdio')
  await expect(author).toContainText(/spec\.js\.prompt\.txt|receipt.?required/i)
  await page.screenshot({ path: screenPath('author-paused-desktop.png'), fullPage: true })
})

const artifactLink = (page, relPath) => page.locator('#artifacts a').filter({ hasText: relPath })
const artifactViewer = (page) => page.getByLabel('Artifact viewer')

async function openArtifact(page, relPath) {
  const link = artifactLink(page, relPath)
  await link.scrollIntoViewIfNeeded()
  await expect(link).toBeVisible()
  await link.click()
  await expect(artifactViewer(page)).toBeVisible()
  return artifactViewer(page)
}

async function backToRun(page, runId) {
  await page.getByRole('button', { name: runId, exact: true }).click()
  await expect(page.getByRole('heading', { name: runId, exact: true })).toBeVisible()
}

test('v2 plan-unconfirmed revision shows current, history, feedback, and procedures', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoRun(page, baseUrl, RUNS.v2Revision)
  await expect(phaseRow(page, 'plan')).toHaveAttribute('data-disposition', 'halted')
  const plan = await openPhase(page, 'plan')
  await expect(plan).toContainText('--plan-feedback')
  await expect(plan).toContainText('never approves')
  const inputs = await openPhase(page, 'inputs')
  await expect(inputs).toContainText(/QPO sidecar|qa_automation_requirements/)
  await expect(artifactLink(page, 'ledger/automation_contract.json')).toBeVisible()
  await expect(artifactLink(page, 'work/automation_plan.md')).toBeVisible()
  await expect(artifactLink(page, 'context/plan_feedback/r1.json')).toBeVisible()
  await expect(artifactLink(page, 'ledger/history/r1/automation_contract.json')).toBeVisible()
  await expect(artifactLink(page, 'context/automation_requirements.json')).toBeVisible()

  const contract = await openArtifact(page, 'ledger/automation_contract.json')
  await expect(contract).toContainText('wdio-author-contract/v2')
  await expect(contract).toContainText(PROCEDURE_ACTION)
  await expect(contract).toContainText('selected_case')
  await backToRun(page, RUNS.v2Revision)

  const currentPlan = await openArtifact(page, 'work/automation_plan.md')
  await expect(currentPlan).toContainText(PROCEDURE_ACTION)
  await expect(currentPlan).toContainText(PROCEDURE_EXPECTED)
  await expect(currentPlan).toContainText('selected_case')
  await backToRun(page, RUNS.v2Revision)

  const feedback = await openArtifact(page, 'context/plan_feedback/r1.json')
  await expect(feedback).toContainText(FEEDBACK_SHA256)
  await backToRun(page, RUNS.v2Revision)

  const prior = await openArtifact(page, 'ledger/history/r1/automation_plan.md')
  await expect(prior).toContainText(PRIOR_PURPOSE)
  await backToRun(page, RUNS.v2Revision)

  await expectNoClip(page, 1440)
  mkdirSync(SCREEN_DIR, { recursive: true })
  mkdirSync(EVIDENCE_DIR, { recursive: true })
  const desktopPng = screenPath('v2-revision-desktop.png')
  await page.screenshot({ path: desktopPng, fullPage: true })
  copyFileSync(desktopPng, join(EVIDENCE_DIR, 'v2-revision-desktop.png'))
})

test('v1 unfinished resume still renders without history artifacts', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await gotoRun(page, baseUrl, RUNS.v1Resume)
  await expect(phaseRow(page, 'plan')).toHaveAttribute('data-disposition', 'halted')
  await expect(artifactLink(page, 'ledger/automation_contract.json')).toBeVisible()
  await expect(page.locator('#artifacts a').filter({ hasText: 'ledger/history/' })).toHaveCount(0)
  const contract = await openArtifact(page, 'ledger/automation_contract.json')
  await expect(contract).toContainText('wdio-author-contract/v1')
  await expect(contract).not.toContainText('wdio-author-contract/v2')
  await backToRun(page, RUNS.v1Resume)
  await expectNoClip(page, 1440)
})
