import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import {
  captureHierarchy, captureInvestigationLayout, captureServedAssets, fetchQueueAndCases,
  frozenFutureLayout, isolatedCaptureShouldAttach, jsonGet, openInvestigationFromStart,
  PILOT_KEYS, readIndexLedgers, waitForPinnedPacket,
} from './stage3-capture-helpers.mjs'

export {
  captureHierarchy, captureInvestigationLayout, captureServedAssets, fetchQueueAndCases,
  frozenFutureLayout, isolatedCaptureShouldAttach, jsonGet, openInvestigationFromStart,
  PILOT_KEYS, readIndexLedgers, waitForPinnedPacket,
}

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const listed = value => (Array.isArray(value) ? value : [])

export async function openCaseMatrix(page) {
  await page.locator('[data-queue-row][data-case-key="BCIN-6936"]').click()
  await waitForPinnedPacket(page, 'BCIN-6936')
  await page.locator('[data-node-open="tests"]').click()
  await expect(page.locator('[data-test-detail]')).toBeVisible()
  const displayedAssertion = await page.locator('[data-historical-assertion]').innerText()
  const originalAttempt = await page.locator('[data-original-attempt]').innerText()
  const later = await page.locator('[data-later-evidence]').innerText()
  expect(later).toMatch(/26\.09/)
  await page.locator('[data-open-test-matrix]').first().click()
  await expect(page.locator('[data-test-matrix]')).toBeVisible()
  return { displayedAssertion, originalAttempt, later }
}

export async function openReleaseMatrix(page) {
  await page.getByRole('tab', { name: 'Released changes' }).click()
  const details = page.locator('[data-feature-details][data-selected-release="25.11"]')
  if (await details.count() === 0) {
    await page.locator('[data-feature-release="25.11"]').click()
  }
  await expect(details).toBeVisible()
  await details.locator('[data-open-test-matrix]').click()
  await expect(page.locator('[data-test-matrix]')).toBeVisible({ timeout: 15_000 })
}

export async function captureMatrixEntry(page, kind) {
  const cellIds = await page.locator('[data-matrix-cell]').evaluateAll(
    nodes => nodes.map(node => node.getAttribute('data-cell-id')).filter(Boolean).sort(),
  )
  const raw = await page.evaluate(async () => {
    const response = await fetch('/api/test-matrix?release=25.11')
    const text = await response.text()
    return { ok: response.ok, status: response.status, text }
  })
  expect(raw.ok).toBe(true)
  const body = JSON.parse(raw.text)
  return {
    kind, context: body.context ?? { featureRelease: '25.11', bundleVersion: null, caseRevision: null },
    caseRefs: listed(body.caseRefs), cellIds, memberIds: [...cellIds], bodyHash: sha256(raw.text),
    visibleScope: { evidenceScopeId: body.context?.snapshotId ?? 'scope', membersExposed: true },
    evidenceScopeId: body.context?.snapshotId ?? body.context?.featureRelease ?? 'scope',
    caseKeys: listed(body.caseRefs).map(row => row.caseKey), raw: body,
  }
}

export async function captureHistoricalDispositions(page, packets) {
  await page.locator('[data-queue-row][data-case-key="BCIN-6936"]').click()
  await waitForPinnedPacket(page, 'BCIN-6936')
  await page.locator('[data-node-open="tests"]').click()
  await expect(page.locator('[data-test-detail]')).toBeVisible()
  const later = await page.locator('[data-later-evidence]').innerText()
  await page.locator('[data-node-close]').click()
  await page.locator('[data-queue-row][data-case-key="BCFR-4871"]').click()
  await waitForPinnedPacket(page, 'BCFR-4871')
  await page.locator('[data-node-open="tests"]').click()
  await expect(page.locator('[data-test-detail]')).toBeVisible()
  const unavailable = await page.locator('[data-unavailable-reason]').innerText()
  const nextSource = await page.locator('[data-next-lookup]').innerText()
  await expect(page.locator('[data-test-detail]')).not.toContainText(/not tested/i)
  return [
    { kind: 'applicable', caseKey: 'BCIN-6936', memberId: 'CHK-01', originalApplicability: 'applicable', originalIdentity: { id: 'CHK-01' } },
    { kind: 'later', caseKey: 'BCIN-6936', sourceId: 'BCIN-9122', label: '26.09', originalApplicability: 'later', synthetic: false, originalIdentity: { id: 'a-later-26.09', version: '26.09' }, displayedText: later },
    { kind: 'unrelated', caseKey: 'BCIN-6968', memberId: 'CHK-unrelated', originalApplicability: 'unrelated', originalIdentity: { id: 'unrelated-1' } },
    { kind: 'missing-identity', caseKey: 'BCDA-8065', originalApplicability: 'missing-identity', originalIdentity: null },
    { kind: 'unavailable', caseKey: 'BCFR-4871', displayedText: unavailable, nextSource, originalApplicability: 'unavailable', receiptId: packets['BCFR-4871']?.testEvidence?.acquisitionReceiptIds?.[0] ?? 'rcpt-missing-history' },
  ]
}

export function acquisitionEvidenceOf({ ledgers = {}, familyReceipts = {} } = {}) {
  return Object.fromEntries(PILOT_KEYS.map(key => {
    const ledger = ledgers[key] ?? {}
    const families = familyReceipts[key] ?? {}
    return [key, {
      caseKey: key, ...ledger, families,
      receiptIds: listed(ledger.receiptIds),
      originalHashes: listed(ledger.originalHashes),
      attemptsCount: Number(ledger.attemptsCount ?? ledger.cost?.requestCount ?? 0),
      certifiedNoTesting: ledger.certifiedNoTesting === true,
      outcome: ledger.outcome ?? (Object.keys(families).length ? 'captured' : 'bounded-search-incomplete'),
      inspectedScope: Object.keys(families), skippedScope: listed(ledger.skippedScope),
    }]
  }))
}

export function testEvidencePinsOf(packets) {
  return Object.fromEntries(PILOT_KEYS.map(key => {
    const refs = packets[key]?.evidenceRevisionRefs ?? {}
    const evidence = packets[key]?.testEvidence ?? {}
    const assertion = listed(evidence.assertions)[0]
    const attempt = listed(evidence.attempts)[0]
    return [key, {
      lookupDigest: refs.lookupDigest, requirementDigest: refs.requirementDigest,
      attemptDigest: refs.attemptDigest, cellDigest: refs.cellDigest,
      displayedAssertion: assertion?.assertionId ?? assertion?.checkId ?? null,
      originalAttemptId: attempt?.id ?? null, originalCheckId: attempt?.checkId ?? null,
      receiptIds: listed(evidence.acquisitionReceiptIds),
      sourceLocators: listed(refs.sourceLocators), sourceDigests: listed(refs.sourceDigests),
    }]
  }))
}

export function readFamilyReceipts(identityPath) {
  if (!identityPath) return {}
  const identity = JSON.parse(readFileSync(identityPath, 'utf8'))
  return Object.fromEntries(PILOT_KEYS.map(key => {
    const locators = identity.evidenceIndex?.cases?.[key]?.familyLocators ?? {}
    return [key, Object.fromEntries(Object.entries(locators).map(([family, row]) => {
      if (!row?.path || /(?:^|\/)CURRENT\.json$/.test(row.path)) throw new Error(`missing family locator for ${key} ${family}`)
      return [family, JSON.parse(readFileSync(row.path, 'utf8'))]
    }))]
  }))
}
