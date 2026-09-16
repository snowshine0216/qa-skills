import { describe, expect, it } from 'vitest'
import {
  buildAcquisitionReceipt,
  validateAcquisitionReceipt,
} from '../../lib/evidence/acquisitionReceipt.mjs'

const LIMITS = Object.freeze({
  requestCeiling: 90,
  elapsedMs: 900000,
  retryCeiling: 1,
  pageSize: 100,
  pageCeiling: 3,
  jiraCeiling: 48,
  githubCeiling: 42,
})

const digest = (value) => `${value}`.repeat(64).replace(/[^a-f0-9]/g, 'a').slice(0, 64).padEnd(64, 'a')

const base = (overrides = {}) => ({
  sourceKind: 'jira-comments',
  sourceLocator: { kind: 'jira-issue', key: 'SRC-1000' },
  scope: {
    caseKeys: ['TEST-0001', 'TEST-0002'],
    sourceKeys: ['SRC-1000'],
    complete: false,
    missingDimensions: ['jira-comments-remainder'],
  },
  query: { method: 'GET', path: '/rest/api/3/issue/SRC-1000/comment', startAt: 0, maxResults: 100 },
  requestedVersion: null,
  resolvedVersion: 'updated:1',
  startedAt: '2026-09-14T00:00:00.000Z',
  finishedAt: '2026-09-14T00:00:01.000Z',
  status: 'truncated',
  reason: 'comment-page-ceiling',
  pageCount: 3,
  itemCount: 300,
  serverHasMore: true,
  truncated: true,
  limits: LIMITS,
  contentDigests: [{
    representation: 'canonical-provider-json/v1',
    contentDigest: digest(1),
    byteLength: 12,
    wireBytesDigest: null,
    sanitizedDerivativeDigest: digest(2),
  }],
  dependentCaseKeys: ['TEST-0001', 'TEST-0002'],
  adapterVersion: 'case-acquisition-sources/v1',
  nextAction: { kind: 'jira-comments', startAt: 300 },
  requestCount: 3,
  continuation: { startAt: 300, reason: 'comment-page-ceiling' },
  resultingFields: ['comments', 'planLinks'],
  ...overrides,
})

describe('canonical acquisition receipts', () => {
  it('canonical acquisition receipts preserve conflicting completeness and missing scopes', () => {
    const comments = validateAcquisitionReceipt(buildAcquisitionReceipt(base()))
    const issue = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
      sourceKind: 'jira-issue',
      status: 'captured',
      reason: null,
      pageCount: 1,
      itemCount: 1,
      serverHasMore: false,
      truncated: false,
      scope: {
        caseKeys: ['TEST-0001'],
        sourceKeys: ['SRC-1000'],
        complete: true,
        missingDimensions: [],
      },
      query: { method: 'getIssue', key: 'SRC-1000' },
      nextAction: null,
      requestCount: 1,
      continuation: null,
      resultingFields: ['summary', 'description', 'sourceId'],
    })))
    const missingManifest = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
      sourceKind: 'product-manifest',
      status: 'not-attempted',
      reason: 'adapter-unavailable',
      pageCount: 0,
      itemCount: 0,
      serverHasMore: null,
      truncated: false,
      query: null,
      requestedVersion: null,
      resolvedVersion: null,
      nextAction: 'supply-product-manifest-adapter',
      requestCount: 0,
      continuation: null,
      resultingFields: [],
      contentDigests: [],
      scope: {
        caseKeys: ['TEST-0001'],
        sourceKeys: ['SRC-1000'],
        complete: false,
        missingDimensions: ['product-manifest', 'affectedArtifact'],
      },
    })))
    const emptySearch = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
      sourceKind: 'github-search',
      status: 'captured',
      reason: null,
      pageCount: 1,
      itemCount: 0,
      serverHasMore: false,
      truncated: false,
      query: { q: 'SRC-1000 is:pr repo:mstr-kiai/web-dossier', page: 1, perPage: 100 },
      continuation: null,
      nextAction: null,
      requestCount: 1,
      resultingFields: ['candidatePrLinks'],
      scope: {
        caseKeys: ['TEST-0001'],
        sourceKeys: ['SRC-1000'],
        complete: false,
        missingDimensions: ['github-search-hits'],
      },
    })))
    expect(comments.schemaVersion).toBe('customer-defect-trends-acquisition-receipt/v1')
    expect(comments.receiptId).toMatch(/^[a-f0-9]{64}$/)
    expect(issue.receiptId).not.toBe(comments.receiptId)
    expect(comments.scope.complete).toBe(false)
    expect(comments.truncated).toBe(true)
    expect(comments.continuation).toMatchObject({ startAt: 300 })
    expect(issue.status).toBe('captured')
    expect(issue.truncated).toBe(false)
    expect(issue.scope.complete).toBe(true)
    expect(missingManifest.status).toBe('not-attempted')
    expect(missingManifest.reason).toBe('adapter-unavailable')
    expect(missingManifest.query).toBeNull()
    expect(missingManifest.scope.missingDimensions).toEqual([
      'product-manifest', 'affectedArtifact',
    ])
    expect(emptySearch.itemCount).toBe(0)
    expect(emptySearch.scope.complete).toBe(false)
    expect(emptySearch.status).not.toBe('not-attempted')
    expect(() => validateAcquisitionReceipt(buildAcquisitionReceipt(base({
      status: 'captured', truncated: false, continuation: { startAt: 300 },
      scope: { ...base().scope, complete: true, missingDimensions: [] },
      serverHasMore: false, nextAction: null,
    })))).toThrow()
    expect(() => validateAcquisitionReceipt(buildAcquisitionReceipt(base({
      status: 'captured', truncated: false, continuation: null, serverHasMore: false,
      itemCount: 0, nextAction: null,
      sourceKind: 'jira-comments',
      scope: { ...base().scope, complete: true, missingDimensions: [] },
    })))).toThrow()
    const prLink = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
      sourceKind: 'github-pr',
      status: 'captured',
      truncated: false,
      serverHasMore: false,
      continuation: null,
      nextAction: null,
      pageCount: 1,
      itemCount: 1,
      query: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
      resultingFields: ['candidatePrLinks'],
      scope: {
        caseKeys: ['TEST-0001'],
        sourceKeys: ['SRC-1000'],
        complete: true,
        missingDimensions: [],
      },
    })))
    expect(prLink.resultingFields).not.toContain('affectedArtifact')
    expect(prLink.resultingFields).not.toContain('causalProof')
    expect(comments.contentDigests[0].wireBytesDigest).toBeNull()
    expect(comments.contentDigests[0].sanitizedDerivativeDigest).not.toBe(
      comments.contentDigests[0].contentDigest,
    )
  })

  it('historical source kind extension preserves old acquisition receipts', () => {
    const comments = validateAcquisitionReceipt(buildAcquisitionReceipt(base()))
    expect(comments.receiptId).toBe('b6c8827966735a842e2d0eb1c2515d7e61153d6a423e3c58a765049466e80f3a')
    expect(comments.sourceKind).toBe('jira-comments')
    const kinds = [
      'confluence-page', 'portal-plan', 'planner-plan', 'xmind-attachment', 'execution-source',
    ]
    for (const sourceKind of kinds) {
      const row = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
        sourceKind,
        status: 'not-attempted',
        reason: 'adapter-unavailable',
        query: null,
        requestCount: 0,
        pageCount: 0,
        itemCount: 0,
        serverHasMore: null,
        truncated: false,
        continuation: null,
        nextAction: `supply-${sourceKind}-adapter`,
        contentDigests: [],
        scope: {
          caseKeys: ['TEST-0001'],
          sourceKeys: ['SRC-1000'],
          complete: false,
          missingDimensions: [sourceKind],
        },
      })))
      expect(row.sourceKind).toBe(sourceKind)
      expect(row.receiptId).not.toBe(comments.receiptId)
      expect(row.receiptId).toMatch(/^[a-f0-9]{64}$/)
    }
  })

  it('historical receipt counts preserve explicit null and reject invalid numeric measurements', () => {
    const kinds = [
      'confluence-page', 'portal-plan', 'planner-plan', 'xmind-attachment', 'execution-source',
    ]
    for (const sourceKind of kinds) {
      const explicitNull = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
        sourceKind,
        status: 'captured',
        reason: null,
        query: { family: sourceKind },
        pageCount: null,
        itemCount: null,
        requestCount: null,
        serverHasMore: false,
        truncated: false,
        continuation: null,
        nextAction: null,
        contentDigests: [],
        scope: {
          caseKeys: ['TEST-0001'],
          sourceKeys: ['SRC-1000'],
          complete: false,
          missingDimensions: [sourceKind],
        },
      })))
      expect(explicitNull.pageCount).toBeNull()
      expect(explicitNull.itemCount).toBeNull()
      expect(explicitNull.requestCount).toBeNull()
      const omitted = {
        sourceKind,
        sourceLocator: { kind: sourceKind, caseKey: 'TEST-0001' },
        scope: {
          caseKeys: ['TEST-0001'],
          sourceKeys: ['SRC-1000'],
          complete: false,
          missingDimensions: [sourceKind],
        },
        query: { family: sourceKind },
        status: 'captured',
        reason: null,
        serverHasMore: false,
        truncated: false,
        limits: LIMITS,
        contentDigests: [],
        dependentCaseKeys: ['TEST-0001'],
        nextAction: null,
        continuation: null,
        resultingFields: [],
      }
      const omittedReceipt = validateAcquisitionReceipt(buildAcquisitionReceipt(omitted))
      expect(omittedReceipt.pageCount).toBeNull()
      expect(omittedReceipt.itemCount).toBeNull()
      expect(omittedReceipt.requestCount).toBeNull()
      const notAttempted = validateAcquisitionReceipt(buildAcquisitionReceipt({
        ...omitted,
        status: 'not-attempted',
        query: null,
        reason: 'adapter-unavailable',
      }))
      expect(notAttempted.requestCount).toBe(0)
      expect(notAttempted.pageCount).toBeNull()
      expect(notAttempted.itemCount).toBeNull()
      expect(() => buildAcquisitionReceipt(base({ sourceKind, pageCount: -1 }))).toThrow()
      expect(() => buildAcquisitionReceipt(base({ sourceKind, itemCount: 1.5 }))).toThrow()
      expect(() => buildAcquisitionReceipt(base({ sourceKind, requestCount: Number.NaN }))).toThrow()
      expect(() => buildAcquisitionReceipt(base({ sourceKind, pageCount: Number.POSITIVE_INFINITY }))).toThrow()
      const measured = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
        sourceKind,
        status: 'truncated',
        pageCount: 0,
        itemCount: 3,
        requestCount: 5,
        query: { family: sourceKind },
        contentDigests: [],
        scope: {
          caseKeys: ['TEST-0001'],
          sourceKeys: ['SRC-1000'],
          complete: false,
          missingDimensions: [],
        },
      })))
      expect(measured.pageCount).toBe(0)
      expect(measured.itemCount).toBe(3)
      expect(measured.requestCount).toBe(5)
    }
    const comments = validateAcquisitionReceipt(buildAcquisitionReceipt(base({ pageCount: null })))
    expect(comments.pageCount).toBe(0)
    expect(comments.itemCount).toBe(300)
    expect(comments.requestCount).toBe(3)
  })

  it('instrumentation and exposure receipts preserve canonical v1 history', () => {
    const comments = validateAcquisitionReceipt(buildAcquisitionReceipt(base()))
    expect(comments.receiptId).toBe('b6c8827966735a842e2d0eb1c2515d7e61153d6a423e3c58a765049466e80f3a')
    const kinds = ['coverage-instrumentation', 'exposure-source']
    for (const sourceKind of kinds) {
      const measured = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
        sourceKind,
        status: 'captured',
        reason: null,
        query: { family: sourceKind },
        pageCount: 2,
        itemCount: 8,
        requestCount: 2,
        serverHasMore: false,
        truncated: false,
        continuation: null,
        nextAction: null,
        scope: {
          caseKeys: ['TEST-0001'],
          sourceKeys: ['SRC-1000'],
          complete: true,
          missingDimensions: [],
        },
      })))
      expect(measured.sourceKind).toBe(sourceKind)
      expect(measured.pageCount).toBe(2)
      expect(measured.itemCount).toBe(8)
      expect(measured.requestCount).toBe(2)
      expect(measured.receiptId).toMatch(/^[a-f0-9]{64}$/)
      expect(measured.receiptId).not.toBe(comments.receiptId)
      const missingAdapter = validateAcquisitionReceipt(buildAcquisitionReceipt(base({
        sourceKind,
        status: 'not-attempted',
        reason: 'adapter-unavailable',
        query: null,
        requestCount: 0,
        pageCount: 0,
        itemCount: 0,
        serverHasMore: null,
        truncated: false,
        continuation: null,
        nextAction: `supply-${sourceKind}-adapter`,
        contentDigests: [],
        resultingFields: [],
        scope: {
          caseKeys: ['TEST-0001'],
          sourceKeys: ['SRC-1000'],
          complete: false,
          missingDimensions: [sourceKind],
        },
      })))
      expect(missingAdapter.status).toBe('not-attempted')
      expect(missingAdapter.requestCount).toBe(0)
      expect(missingAdapter.query).toBeNull()
    }
    expect(validateAcquisitionReceipt(buildAcquisitionReceipt(base())).receiptId)
      .toBe(comments.receiptId)
  })
})
