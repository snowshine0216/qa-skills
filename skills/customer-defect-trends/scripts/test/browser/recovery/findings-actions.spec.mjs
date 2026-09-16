import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect as baseExpect, test } from '@playwright/test'
import { startPersistedServer } from './persisted-server.mjs'

const expect = baseExpect.configure({ timeout: 8_000 })
const NODE_IDS = ['customer', 'change', 'artifact', 'tests', 'investigation', 'action']
const LAYOUT = [
  '[data-case-queue]',
  '[data-pinned-case]',
  '[data-supporting-evidence]',
  '[data-proposed-action]',
]

let harness
let outputRoot

async function openOrigins(page) {
  await page.goto(`${harness.url}/?view=origins&featureRelease=25.12`, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-origin-findings]')).toBeVisible()
}

async function investigationApi(page) {
  return page.evaluate(async () => {
    const manager = await fetch('/api/manager?release=25.12').then((response) => response.json())
    return fetch(`/api/investigation?release=25.12&bundleVersion=${manager.bundleVersion}`)
      .then((response) => response.json())
  })
}

async function openInvestigation(page, caseKey) {
  await page.goto(
    `${harness.url}/?view=investigation&featureRelease=25.12&reportBuild=25.12&case=${caseKey}`,
    { waitUntil: 'domcontentloaded' },
  )
  await expect(page.locator('[data-investigation]')).toBeVisible()
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', caseKey)
}

test.beforeEach(async ({}, testInfo) => {
  outputRoot = await mkdtemp(join(tmpdir(), 'cdt-recovery-findings-actions-'))
  harness = await startPersistedServer({
    outputRoot,
    seedInvestigation: true,
    seedApplicability: true,
    seedFindings: true,
    findingsVariant: testInfo.title === 'source-observation-survives-empty-contrast'
      ? 'observation-only'
      : 'complete',
  })
})

test.afterEach(async () => {
  await harness?.close()
  if (outputRoot) await rm(outputRoot, { recursive: true, force: true })
  harness = null
  outputRoot = null
})

test('source-observation-survives-empty-contrast', async ({ page }) => {
  await openOrigins(page)
  const observation = page.locator('[data-claim-kind="source-observation"]')
  await expect(observation).toHaveCount(1)
  await expect(observation).toContainText('6 / 67')
  await expect(page.locator('[data-claim-kind="association"]')).toHaveCount(0)
  await expect(page.locator('[data-claim-kind="case-mechanism"]')).toHaveCount(0)
  await expect(page.locator('[data-claim-readiness="association"]')).toContainText('no-contrast-input')
  await expect(page.locator('[data-claim-readiness="case-mechanism"]')).toContainText('no-classified-mechanisms')
  const api = await investigationApi(page)
  expect(api.findings).toEqual([])
  expect(api.caseMechanisms).toEqual([])
  expect(api.sourceObservations[0]).toMatchObject({
    supportedCount: 6,
    unknownCount: 58,
    total: 67,
  })
})

test('all-claim-kinds-retain-member-links', async ({ page }) => {
  await openOrigins(page)
  const rows = page.locator('[data-claim-kind]')
  await expect(rows).toHaveCount(4)
  const kinds = await rows.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-claim-kind')))
  expect(kinds).toEqual(['source-observation', 'association', 'case-mechanism', 'case-mechanism'])

  const api = await investigationApi(page)
  const expectedQueue = await page.evaluate(async () => fetch('/api/cases?reportBuild=25.12')
    .then((response) => response.json())
    .then((body) => body.rows.map((row) => row.caseKey)))
  expect(api.sourceObservations[0].memberRefs).toEqual(['BCIN-6936'])
  expect(api.findings[0].memberRefs).toEqual(['BCIN-6968'])
  expect(api.caseMechanisms.map((row) => row.memberRefs)).toEqual([
    ['BCIN-6936'],
    ['BCDA-9507'],
  ])

  const observation = page.locator('[data-claim-kind="source-observation"]')
  await expect(observation.locator('button[data-member-id]')).toHaveCount(1)
  await observation.locator('button[data-member-id]').click()
  await expect(page.locator('[data-issue-detail]')).toContainText('BCIN-6936')
  await page.locator('[data-drawer-close]').click()

  const association = page.locator('[data-claim-kind="association"]')
  await expect(association.locator('[data-comparison-cell]')).toHaveCount(4)
  await association.locator('[data-comparison-cell="n11"]').click()
  const numeratorIds = await page.locator('[data-numerator] [data-member-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.textContent))
  expect(numeratorIds).toEqual(api.findings[0].comparison.cells.n11.ids)
  await page.locator('[data-drawer-close]').click()

  const mechanisms = page.locator('[data-claim-kind="case-mechanism"]')
  await expect(mechanisms.locator('button[data-open-case]')).toHaveCount(2)
  await mechanisms.locator('button[data-open-case="BCDA-9507"]').click()
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', 'BCDA-9507')
  await expect(page.locator('[data-queue-row]')).toHaveCount(expectedQueue.length)
  const navigation = await page.evaluate(({ nodeIds }) => ({
    queue: [...document.querySelectorAll('[data-queue-row]')]
      .map((node) => node.getAttribute('data-case-key')),
    nodes: [...document.querySelectorAll('[data-pinned-case] [data-node-id]')]
      .map((node) => node.getAttribute('data-node-id')),
    nodeIds,
  }), { nodeIds: NODE_IDS })
  expect(navigation.queue).toEqual(expectedQueue)
  expect(navigation.nodes).toEqual(navigation.nodeIds)
})

test('later-test-is-not-historical-proof', async ({ page }) => {
  await openInvestigation(page, 'BCIN-6936')
  await page.locator('[data-node-open="tests"]').click()
  await expect(page.locator('[data-later-evidence]')).toContainText('26.09')
  await expect(page.locator('[data-later-evidence]')).toContainText('a-later-26.09')
  const api = await page.evaluate(async () => {
    const manager = await fetch('/api/manager?release=25.12').then((response) => response.json())
    return fetch(`/api/investigation?release=25.12&bundleVersion=${manager.bundleVersion}`)
      .then((response) => response.json())
  })
  const mechanism = api.caseMechanisms.find((row) => row.caseKey === 'BCIN-6936')
  expect(mechanism).toMatchObject({ claimKind: 'association', proofStatus: 'unverified' })
  expect(JSON.stringify(mechanism)).not.toMatch(/"proofStatus":"proven"/)
})

test('proposed-action-is-not-approved', async ({ page }) => {
  await openOrigins(page)
  const card = page.locator('[data-action-id="action-bcin-6936"]')
  await expect(card).toHaveAttribute('data-action-state', 'proposed')
  await expect(card).toHaveAttribute('data-verification-status', 'unverified')
  await expect(card).toHaveAttribute('data-trial-status', 'backlog')
  await expect(card).toHaveAttribute('data-effectiveness', 'not-evaluable')
  await expect(card).not.toContainText(/approved|implemented/i)
  await page.locator('[data-view-choice="investigation"]').click()
  await expect(page.locator('[data-investigation]')).toBeVisible()
  await page.locator('[data-queue-row][data-case-key="BCIN-6936"]').click()
  await expect(page.locator('[data-pinned-case]')).toHaveAttribute('data-case-key', 'BCIN-6936')
  const action = page.locator('[data-proposed-action]')
  await expect(action).toHaveAttribute('data-action-state', 'proposed')
  await expect(action).toHaveAttribute('data-verification-status', 'unverified')
  await expect(action).toHaveAttribute('data-trial-status', 'backlog')
  await expect(action).toHaveAttribute('data-effectiveness', 'not-evaluable')
  await expect(action).not.toContainText(/approved|implemented/i)
  await page.locator('[data-view-choice="origins"]').click()
  const synthetic = page.locator('[data-action-id="action-synthetic-s6"]')
  await expect(synthetic).toHaveAttribute('data-action-state', 'implemented')
  await expect(synthetic).toHaveAttribute('data-verification-status', 'unverified')
  await expect(synthetic.locator('[data-synthetic-label]')).toHaveText('Synthetic')
  const prevention = await page.evaluate(async () => {
    const manager = await fetch('/api/manager?release=25.12').then((response) => response.json())
    return manager.analytics.prevention
  })
  expect(prevention.automaticReleaseClearance).toBe(false)
  expect(prevention.actions.find((row) => row.actionId === 'action-bcin-6936')).toMatchObject({
    state: 'proposed',
    approval: null,
    verification: { status: 'unverified' },
    trialStatus: 'backlog',
    effectiveness: { label: 'not-evaluable' },
  })
})

test('restored-C-layout-remains-unchanged', async ({ page }) => {
  await openInvestigation(page, 'BCIN-6936')
  const evidence = await page.evaluate(({ nodeIds, selectors }) => {
    const root = document.querySelector('[data-investigation]')
    const html = root.innerHTML
    return {
      nodeIds: [...root.querySelectorAll('[data-pinned-case] [data-node-id]')]
        .map((node) => node.getAttribute('data-node-id')),
      layout: selectors.map((selector) => html.indexOf(root.querySelector(selector)?.outerHTML.slice(0, 40))),
      hasTopSummary: Boolean(root.querySelector('[data-top-summary], [data-investigation-filter]')),
      hasOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      expectedNodeIds: nodeIds,
    }
  }, { nodeIds: NODE_IDS, selectors: LAYOUT })
  expect(evidence.nodeIds).toEqual(evidence.expectedNodeIds)
  expect(evidence.layout.every((position, index) => position > (evidence.layout[index - 1] ?? -1))).toBe(true)
  expect(evidence.hasTopSummary).toBe(false)
  expect(evidence.hasOverflow).toBe(false)
})
