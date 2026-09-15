import { describe, expect, it } from 'vitest'
import {
  buildHistoricalSource,
  validateHistoricalSource,
} from '../../lib/evidence/historicalSource.mjs'
import { buildAcquisitionReceipt } from '../../lib/evidence/acquisitionReceipt.mjs'

const digest = (value) => `${value}`.repeat(64).replace(/[^a-f0-9]/g, 'a').slice(0, 64).padEnd(64, 'a')

const receipt = buildAcquisitionReceipt({
  sourceKind: 'confluence-page',
  sourceLocator: { kind: 'confluence-page', pageId: 'page-1', version: 3 },
  scope: { caseKeys: ['BCDA-9507'], sourceKeys: ['DE332316'], complete: true, missingDimensions: [] },
  query: { method: 'GET', path: '/wiki/api/v2/pages/page-1', version: 3, bodyFormat: 'storage' },
  requestedVersion: 3, resolvedVersion: 3,
  startedAt: '2026-09-15T00:00:00.000Z', finishedAt: '2026-09-15T00:00:01.000Z',
  status: 'captured', reason: null, pageCount: 1, itemCount: 1,
  serverHasMore: false, truncated: false,
  limits: { requestCeiling: 90, elapsedMs: 900000, retryCeiling: 1, pageSize: 25, pageCeiling: 8 },
  contentDigests: [{
    representation: 'confluence-storage/v1', contentDigest: digest(3), byteLength: 12,
    wireBytesDigest: null, sanitizedDerivativeDigest: digest(4),
  }],
  dependentCaseKeys: ['BCDA-9507'], adapterVersion: 'historical-source/v1',
  nextAction: null, requestCount: 1, continuation: null, resultingFields: ['historicalBody'],
})

describe('historical source DTO', () => {
  it('historical source DTO keeps version availability distinct from retrieval time', () => {
    const source = validateHistoricalSource(buildHistoricalSource({
      identity: {
        kind: 'confluence', origin: 'https://x.atlassian.net', id: 'page-1', version: 3,
        digest: digest(3), retrievedAt: '2026-09-15T00:00:01.000Z',
        availableAt: '2025-06-15T00:00:00.000Z',
      },
      sourceKind: 'defect',
      sourceKey: 'DE332316',
      receiptIds: [receipt.receiptId],
      acquisitionStatus: 'captured',
      reason: null,
      nextAction: null,
      content: {
        format: 'confluence-storage', text: 'body', digest: digest(3), byteLength: 4,
        extractionStatus: 'extracted',
        assertions: [{
          assertionId: 'CHK-1', planIdentity: { kind: 'confluence', id: 'page-1', version: 3 },
          title: 'Open report', expectedResult: 'Grid renders', evidenceIds: [receipt.receiptId],
          locator: { kind: 'table-row', start: 0, end: 4 },
        }],
      },
      provenance: {
        pageCreatedAt: '2024-02-01T00:00:00.000Z',
        versionAvailableAt: '2025-06-15T00:00:00.000Z',
        versionEvidenceIds: [receipt.receiptId],
      },
      scope: {
        inspectedLocators: ['page-1@3'], skippedLocators: [], listingRows: 60, contentReads: 1,
        pageCount: 1, requestCount: 2, continuation: null, complete: true,
      },
    }))
    expect(source.schemaVersion).toBe('customer-defect-trends-historical-source/v1')
    expect(source.identity.availableAt).toBe('2025-06-15T00:00:00.000Z')
    expect(source.identity.availableAt).not.toBe(source.identity.retrievedAt)
    expect(source.identity.availableAt).not.toBe(source.provenance.pageCreatedAt)
    expect(source.provenance.versionAvailableAt).toBe(source.identity.availableAt)
    expect(source.identity.availableAt).not.toBe(source.scope.startedAt)
    expect(source.receiptIds).toEqual([receipt.receiptId])
    expect(source.sourceKind).toBe('defect')
    expect(source.sourceKey).toBe('DE332316')
  })
})
