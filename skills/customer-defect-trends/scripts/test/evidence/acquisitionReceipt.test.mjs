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
})
