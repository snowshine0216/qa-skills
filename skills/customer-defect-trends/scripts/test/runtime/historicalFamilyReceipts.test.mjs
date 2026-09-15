import {
  cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import {
  historicalFamilyReceipt,
  persistHistoricalFamilyReceipts,
  reconcileHistoricalFamilyReceipts,
} from '../../lib/runtime/historicalFamilyReceipts.mjs'

const NOW = '2026-09-15T05:03:50.645Z'
const DIGEST = 'ab'.repeat(32)
const PRODUCTION = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-15-stage4/s4/acquisition/family-receipts'

const plannerLater = Object.freeze({
  id: 'plan-later-1',
  kind: 'planner-plan',
  reason: 'postdates-cutoff',
  product: { version: '26.09' },
  finishedAt: '2026-08-12T10:00:00.000Z',
  sourceId: 'BCIN-9122',
})

function familyRow(family, extra = {}) {
  return { family, reason: extra.reason ?? null, nextAction: extra.nextAction ?? 'retrieve' }
}

function plannerOnlyLookup() {
  return {
    laterEvidence: [plannerLater],
    discoveredAttempts: [],
    executed: { status: 'unknown', attempts: [] },
    planned: { status: 'unknown', scenarios: [] },
    sources: [],
  }
}

function measuredLookup() {
  const contentDigests = [{
    representation: 'local-file',
    contentDigest: DIGEST,
    byteLength: 24,
    wireBytesDigest: null,
    sanitizedDerivativeDigest: null,
  }]
  return {
    laterEvidence: [plannerLater],
    discoveredAttempts: [{ id: 'a1', unitId: 'U', result: 'pass', locator: 'journal:1' }],
    executed: { status: 'unknown', attempts: [] },
    executionSearch: {
      schemaVersion: 'cdt-historical-search-provenance/v1',
      status: 'truncated',
      reason: 'max-runs',
      complete: false,
      inventoryComplete: false,
      truncated: true,
      scope: {
        featureKey: 'BCIN-9122',
        sourceRootIds: [DIGEST],
        inspectedRunIds: [DIGEST],
        skippedRunIds: [],
        missingDimensions: ['execution-remainder'],
      },
      limits: { maxRuns: 1, maxFiles: 120 },
      requestCount: 5,
      pageCount: 0,
      itemCount: 3,
      contentDigests,
    },
    familyAcquisitions: {
      'execution-source': {
        sourceKind: 'execution-source',
        sourceRefs: [{ sourceId: DIGEST, contentDigest: DIGEST, representation: 'local-file', byteLength: 24 }],
        receiptRefs: [],
        status: 'truncated',
        reason: 'max-runs',
        query: { featureKey: 'BCIN-9122' },
        startedAt: '2026-08-17T05:07:08.147Z',
        finishedAt: '2026-08-17T14:16:24.294Z',
        scope: { complete: false, missingDimensions: ['execution-remainder'] },
        ioCounts: { directoryList: 1, fileRead: 4, providerRequest: 0 },
        pageCount: 0,
        itemCount: 3,
        requestCount: 5,
        truncated: true,
        limits: { maxRuns: 1, maxFiles: 120 },
        contentDigests,
      },
    },
  }
}

function walkReceipts(root) {
  return readdirSync(root).flatMap((caseKey) => {
    const dir = join(root, caseKey)
    if (!statSync(dir).isDirectory()) return []
    return readdirSync(dir).filter((name) => name.endsWith('.json')).map((name) => {
      const path = join(dir, name)
      const bytes = readFileSync(path)
      return {
        caseKey,
        sourceKind: name.replace(/\.json$/, ''),
        path,
        bytes,
        digest: sha256Hex(bytes),
        receipt: JSON.parse(bytes.toString('utf8')),
      }
    })
  })
}

describe('historical family receipts', () => {
  it('planner-only later evidence never marks execution-source captured', () => {
    const receipt = historicalFamilyReceipt({
      familyRow: familyRow('execution-source'),
      caseKey: 'BCIN-6936',
      lookup: plannerOnlyLookup(),
      now: NOW,
    })
    expect(receipt.status).not.toBe('captured')
    expect(receipt.scope.complete).toBe(false)
    expect(receipt.pageCount).not.toBe(1)
    expect(receipt.itemCount).not.toBe(1)
    expect(receipt.requestCount).not.toBe(1)
    expect(receipt.contentDigests).toEqual([])
    const planner = historicalFamilyReceipt({
      familyRow: familyRow('planner-plan'),
      caseKey: 'BCIN-6936',
      lookup: plannerOnlyLookup(),
      now: NOW,
    })
    expect(planner.status).toBe('captured')
  })

  it('historical family receipts preserve measured counts digests and incomplete scope', () => {
    const receipt = historicalFamilyReceipt({
      familyRow: familyRow('execution-source'),
      caseKey: 'BCIN-6936',
      lookup: measuredLookup(),
      now: NOW,
    })
    expect(receipt.status).toBe('truncated')
    expect(receipt.pageCount).toBe(0)
    expect(receipt.itemCount).toBe(3)
    expect(receipt.requestCount).toBe(5)
    expect(receipt.scope.complete).toBe(false)
    expect(receipt.truncated).toBe(true)
    expect(receipt.contentDigests).toEqual([{
      representation: 'local-file',
      contentDigest: DIGEST,
      byteLength: 24,
      wireBytesDigest: null,
      sanitizedDerivativeDigest: null,
    }])
    expect(receipt.pageCount).not.toBe(1)
    expect(receipt.itemCount).not.toBe(1)
  })

  it('historical family receipts retain original timing and query or explicit unavailable telemetry', () => {
    const notAttempted = historicalFamilyReceipt({
      familyRow: familyRow('execution-source', { reason: 'not-attempted', nextAction: 'supply-execution-source-locator' }),
      caseKey: 'BCIN-6936',
      lookup: null,
      now: NOW,
    })
    expect(notAttempted.status).toBe('not-attempted')
    expect(notAttempted.query).toBeNull()
    expect(notAttempted.requestCount).toBe(0)
    expect(notAttempted.startedAt).toBeNull()
    expect(notAttempted.finishedAt).toBeNull()

    const original = historicalFamilyReceipt({
      familyRow: familyRow('execution-source'),
      caseKey: 'BCIN-6936',
      lookup: measuredLookup(),
      now: NOW,
    })
    expect(original.startedAt).toBe('2026-08-17T05:07:08.147Z')
    expect(original.finishedAt).toBe('2026-08-17T14:16:24.294Z')
    expect(original.startedAt).not.toBe(NOW)
    expect(original.query).toEqual({ featureKey: 'BCIN-9122' })

    const unavailable = historicalFamilyReceipt({
      familyRow: familyRow('execution-source'),
      caseKey: 'BCIN-6968',
      lookup: {
        laterEvidence: [],
        discoveredAttempts: [{ id: 'a1', unitId: 'U', result: 'pass' }],
        executed: { attempts: [{ id: 'a1', unitId: 'U' }] },
        familyAcquisitions: {
          'execution-source': {
            sourceKind: 'execution-source',
            status: 'captured',
            reason: 'search-telemetry-unavailable',
            query: null,
            startedAt: null,
            finishedAt: null,
            scope: { complete: false, missingDimensions: ['execution-search-telemetry'] },
            pageCount: null,
            itemCount: null,
            requestCount: null,
            truncated: false,
            limits: {},
            contentDigests: [],
            sourceRefs: [],
            receiptRefs: [],
          },
        },
      },
      now: NOW,
    })
    expect(unavailable.startedAt).toBeNull()
    expect(unavailable.finishedAt).toBeNull()
    expect(unavailable.query).toBeNull()
    expect(unavailable.requestCount).toBeNull()
    expect(unavailable.pageCount).toBeNull()
    expect(unavailable.itemCount).toBeNull()
    expect(unavailable.scope.complete).toBe(false)
  })

  it('historical receipt reconciliation preserves predecessor bytes and records affected claim digests', () => {
    expect(existsSync(PRODUCTION)).toBe(true)
    const productionBefore = walkReceipts(PRODUCTION)
    expect(productionBefore).toHaveLength(30)
    const copiesRoot = mkdtempSync(join(tmpdir(), 'cdt-family-receipt-copies-'))
    cpSync(PRODUCTION, copiesRoot, { recursive: true })
    const predecessors = walkReceipts(copiesRoot)
    const reconstructed = predecessors.map((row) => {
      const lookup = row.sourceKind === 'execution-source' ? plannerOnlyLookup() : {
        ...plannerOnlyLookup(),
        planned: { status: 'unknown', scenarios: [] },
      }
      return {
        caseKey: row.caseKey,
        sourceKind: row.sourceKind,
        receipt: historicalFamilyReceipt({
          familyRow: familyRow(row.sourceKind, { nextAction: row.receipt.nextAction }),
          caseKey: row.caseKey,
          lookup,
          now: NOW,
        }),
      }
    })
    const report = reconcileHistoricalFamilyReceipts({ predecessors, reconstructed })
    const productionAfter = walkReceipts(PRODUCTION)
    const copiesAfter = walkReceipts(copiesRoot)
    expect(productionAfter.map((row) => row.digest)).toEqual(productionBefore.map((row) => row.digest))
    expect(copiesAfter.map((row) => row.digest)).toEqual(predecessors.map((row) => row.digest))
    expect(report.predecessors).toHaveLength(30)
    const affectedExec = report.affected.filter((row) => (
      ['BCIN-6936', 'BCIN-6968'].includes(row.caseKey) && row.sourceKind === 'execution-source'
    ))
    expect(affectedExec).toHaveLength(2)
    for (const row of affectedExec) {
      expect(row.predecessorDigest).toMatch(/^[a-f0-9]{64}$/)
      expect(row.reconstructedDigest).toMatch(/^[a-f0-9]{64}$/)
      expect(row.predecessorDigest).not.toBe(row.reconstructedDigest)
      expect(row.predecessorStatus).toBe('captured')
      expect(row.reconstructedStatus).not.toBe('captured')
    }
    writeFileSync(join(copiesRoot, 'reconciliation.json'), `${JSON.stringify(report)}\n`)
    expect(walkReceipts(PRODUCTION).map((row) => row.digest)).toEqual(
      productionBefore.map((row) => row.digest),
    )
  })

  it('persistHistoricalFamilyReceipts writes five families without using planner laterEvidence as execution', async () => {
    const captureRoot = mkdtempSync(join(tmpdir(), 'cdt-family-persist-'))
    await persistHistoricalFamilyReceipts({
      captureRoot,
      keys: ['BCIN-6936'],
      prepared: [{ packet: { caseKey: 'BCIN-6936' }, lookup: plannerOnlyLookup() }],
      sourceManifest: {
        cases: [{
          caseKey: 'BCIN-6936',
          sourceFamilies: ['confluence-page', 'portal-plan', 'xmind-attachment', 'planner-plan', 'execution-source']
            .map((family) => familyRow(family)),
        }],
      },
      now: NOW,
    })
    const execution = JSON.parse(readFileSync(
      join(captureRoot, 'family-receipts', 'BCIN-6936', 'execution-source.json'),
      'utf8',
    ))
    const planner = JSON.parse(readFileSync(
      join(captureRoot, 'family-receipts', 'BCIN-6936', 'planner-plan.json'),
      'utf8',
    ))
    expect(execution.status).not.toBe('captured')
    expect(planner.status).toBe('captured')
  })
})
