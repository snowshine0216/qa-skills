import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import { captureServedAssets as captureServedAssetsUnordered, frozenFutureLayout, jsonGet } from './stage2-capture-helpers.mjs'

export const PILOT_KEYS = Object.freeze([
  'BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942',
])
export const NODE_IDS = Object.freeze([
  'customer', 'change', 'artifact', 'tests', 'investigation', 'action',
])
export const PR_9507 = 'https://github.com/mstr-kiai/web-dossier/pull/20507'
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

export { frozenFutureLayout, jsonGet }

export async function captureServedAssets(page, url) {
  const assets = await captureServedAssetsUnordered(page, url)
  const byPath = (left, right) => left.path.localeCompare(right.path)
  return {
    ...assets,
    scripts: [...assets.scripts].sort(byPath),
    styles: [...assets.styles].sort(byPath),
  }
}

export async function isolatedCaptureShouldAttach({
  mode, targetUrl, fetchImpl = globalThis.fetch,
} = {}) {
  if (mode !== 'candidate-isolated' || typeof targetUrl !== 'string' || targetUrl === '') return false
  try {
    const response = await fetchImpl(targetUrl)
    return response?.status === 200
  } catch {
    return false
  }
}

export function readIndexLedgers(identityPath) {
  if (!identityPath) throw new Error('CDT_RECOVERY_IDENTITY must name the expected-identity JSON')
  const identity = JSON.parse(readFileSync(identityPath, 'utf8'))
  return Object.fromEntries(PILOT_KEYS.map(key => {
    const path = identity.evidenceIndex?.cases?.[key]?.locators?.[0]?.path
    if (!path || /(?:^|\/)CURRENT\.json$/.test(path)) throw new Error(`missing evidence-index locator for ${key}`)
    return [key, JSON.parse(readFileSync(path, 'utf8'))]
  }))
}

export async function waitForPinnedPacket(page, key = null) {
  const pinned = page.locator('[data-pinned-case]')
  if (key) await expect(pinned).toHaveAttribute('data-case-key', key)
  await expect(pinned).toHaveAttribute('data-availability', /captured|not-collected/)
}

export async function openInvestigationFromStart(page, targetUrl) {
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('[data-page="manager"]')).toBeVisible()
  await page.getByRole('tab', { name: 'Customer origins' }).click()
  await page.locator('[data-report-build-choice="25.12"]').click()
  await page.getByRole('tab', { name: 'Investigation' }).click()
  await expect(page.locator('[data-investigation]')).toBeVisible()
  await expect(page.locator('[data-case-queue]')).toBeVisible()
  await expect(page.locator('[data-queue-row]').first()).toBeVisible()
  for (const key of PILOT_KEYS) {
    await expect(page.locator(`[data-queue-row][data-case-key="${key}"]`)).toBeAttached()
  }
  await waitForPinnedPacket(page)
  return { primaryDeepLinked: false }
}

export async function captureInvestigationLayout(page, testInfo) {
  const measured = await page.evaluate(() => ({
    documentOverflow: document.documentElement.scrollWidth > innerWidth + 1,
    bodyOverflow: document.body.scrollWidth > innerWidth + 1,
    topSummary: Boolean(document.querySelector('[data-stat="population"], [data-split], [data-health]')),
  }))
  expect(measured.documentOverflow).toBe(false)
  expect(measured.bodyOverflow).toBe(false)
  expect(measured.topSummary).toBe(false)
  return { viewport: testInfo.project.use.viewport, documentOverflow: false, bodyOverflow: false }
}

export async function captureHierarchy(page) {
  const observed = await page.evaluate(ids => {
    const root = document.querySelector('[data-investigation]')
    const html = root?.innerHTML ?? ''
    return {
      queue: Boolean(root?.querySelector('[data-case-queue]')),
      nodeIds: [...(root?.querySelectorAll('[data-pinned-case] [data-node-id]') ?? [])]
        .map(node => node.getAttribute('data-node-id')),
      supportingEvidence: Boolean(root?.querySelector('[data-supporting-evidence]')),
      proposedAction: Boolean(root?.querySelector('[data-proposed-action]')),
      topSummary: Boolean(document.querySelector('[data-stat="population"], [data-split]')),
      healthStrip: Boolean(document.querySelector('[data-health]')),
      populationStat: Boolean(document.querySelector('[data-stat="population"]')),
      order: ['data-case-queue', 'data-pinned-case', 'data-supporting-evidence', 'data-proposed-action']
        .map(name => html.indexOf(name)),
      expected: ids,
    }
  }, NODE_IDS)
  expect(observed.queue).toBe(true)
  expect(observed.nodeIds).toEqual([...NODE_IDS])
  expect(observed.supportingEvidence).toBe(true)
  expect(observed.proposedAction).toBe(true)
  expect(observed.topSummary).toBe(false)
  expect(observed.healthStrip).toBe(false)
  expect(observed.order[0]).toBeGreaterThan(-1)
  expect(observed.order[1]).toBeGreaterThan(observed.order[0])
  expect(observed.order[2]).toBeGreaterThan(observed.order[1])
  expect(observed.order[3]).toBeGreaterThan(observed.order[2])
  return {
    queue: true, nodeIds: [...NODE_IDS], supportingEvidence: true, proposedAction: true,
    topSummary: false, healthStrip: false, populationStat: false,
  }
}

export async function fetchQueueAndCases(page) {
  const queue = await jsonGet(page, '/api/cases?reportBuild=25.12')
  const packets = {}
  const packetBodyDigests = {}
  for (const key of PILOT_KEYS) {
    const row = (queue.rows ?? []).find(item => item.caseKey === key)
    const params = new URLSearchParams({ reportBuild: '25.12' })
    if (queue.context) {
      params.set('context', JSON.stringify({ ...queue.context, caseRevision: row?.caseRevision ?? null }))
    }
    const href = `/api/cases/${key}?${params}`
    const raw = await page.evaluate(async path => {
      const response = await fetch(path)
      const text = await response.text()
      return { ok: response.ok, text }
    }, href)
    expect(raw.ok).toBe(true)
    packetBodyDigests[key] = sha256(raw.text)
    packets[key] = JSON.parse(raw.text)
  }
  const casePins = Object.fromEntries(PILOT_KEYS.map(key => {
    const row = (queue.rows ?? []).find(item => item.caseKey === key)
    return [key, { caseRevision: row.caseRevision, artifactDigest: row.artifactDigest }]
  }))
  return { queue, packets, packetBodyDigests, casePins }
}

const reasonOf = (packet, id) => (packet?.nodes ?? []).find(node => node.id === id)?.reason ?? null

export async function capturePilotLinks(page, packets) {
  const rows = []
  for (const key of PILOT_KEYS) {
    await page.locator(`[data-queue-row][data-case-key="${key}"]`).click()
    await waitForPinnedPacket(page, key)
    const packet = packets[key]
    const hrefs = await page.locator('[data-node-id="change"] a').evaluateAll(nodes => nodes.map(node => node.href))
    const evidenceUrls = hrefs.filter(href => href === PR_9507)
    const summary = await page.locator('[data-complaint-summary]').innerText()
    rows.push({
      caseKey: key, complaintSummary: summary || packet?.complaint?.summary,
      sourceRelease: packet?.source?.release ?? null, reviewedUnknown: packet?.source == null,
      evidenceUrls, artifactReason: reasonOf(packet, 'artifact'), testsReason: reasonOf(packet, 'tests'),
    })
  }
  return rows
}
