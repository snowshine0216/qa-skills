import { describe, expect, it } from 'vitest'
import { deriveAcquisitionReadiness } from '../../lib/analytics/acquisitionReadiness.mjs'
import { buildAcquisitionReceipt } from '../../lib/evidence/acquisitionReceipt.mjs'

const SCHEMA = 'customer-defect-trends-analytics-input/v1'
const LIMITS = Object.freeze({
  requestCeiling: 90,
  elapsedMs: 900000,
  retryCeiling: 1,
  pageSize: 100,
  pageCeiling: 3,
  jiraCeiling: 48,
  githubCeiling: 42,
})
const DIGEST = `${'1'.repeat(64)}`

function base(overrides = {}) {
  return {
    sourceKind: 'jira-comments',
    sourceLocator: { kind: 'jira-issue', key: 'SRC-1000' },
    scope: {
      caseKeys: ['TEST-0001'],
      sourceKeys: ['SRC-1000'],
      complete: false,
      missingDimensions: ['jira-comments-remainder'],
    },
    query: { method: 'GET', path: '/rest/api/3/issue/SRC-1000/comment' },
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
      contentDigest: DIGEST,
      byteLength: 12,
      wireBytesDigest: null,
      sanitizedDerivativeDigest: null,
    }],
    dependentCaseKeys: ['TEST-0001'],
    adapterVersion: 'case-acquisition-sources/v1',
    nextAction: { kind: 'jira-comments', startAt: 300 },
    requestCount: 3,
    continuation: { startAt: 300, reason: 'comment-page-ceiling' },
    resultingFields: ['comments'],
    ...overrides,
  }
}

function receipt(overrides) {
  return buildAcquisitionReceipt(base(overrides))
}

const METRICS = Object.freeze([
  Object.freeze({ metricId: 'delivered-code-churn', status: 'computed', value: 12 }),
])
const RELEASE = Object.freeze({ availability: 'full-inventory' })

describe('acquisition readiness', () => {
  it('metric readiness preserves limiting source attempts and original receipt digests', () => {
    const complete = receipt({
      sourceKind: 'github-pr',
      status: 'captured',
      reason: null,
      pageCount: 1,
      itemCount: 1,
      serverHasMore: false,
      truncated: false,
      continuation: null,
      nextAction: null,
      requestCount: 1,
      query: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
      resultingFields: ['candidatePrLinks'],
      scope: {
        caseKeys: ['TEST-0001'],
        sourceKeys: ['SRC-1000'],
        complete: true,
        missingDimensions: [],
      },
    })
    const truncated = receipt()
    const noResults = receipt({
      sourceKind: 'jira-issue',
      status: 'not-found-in-scope',
      reason: 'no-results-in-complete-scope',
      pageCount: 1,
      itemCount: 0,
      serverHasMore: false,
      truncated: false,
      continuation: null,
      nextAction: null,
      requestCount: 1,
      query: { method: 'getIssue', key: 'SRC-1000' },
      contentDigests: [],
      resultingFields: ['summary', 'description', 'sourceId'],
      scope: {
        caseKeys: ['TEST-0001'],
        sourceKeys: ['SRC-1000'],
        complete: true,
        missingDimensions: [],
      },
    })
    const denied = receipt({
      sourceKind: 'github-search',
      status: 'permission-denied',
      reason: 'permission-denied',
      pageCount: 0,
      itemCount: 0,
      serverHasMore: false,
      truncated: false,
      continuation: null,
      nextAction: null,
      requestCount: 1,
      query: { q: 'SRC-1000 is:pr' },
      contentDigests: [],
      resultingFields: ['candidatePrLinks'],
    })
    const historical = receipt({
      sourceKind: 'confluence-page',
      status: 'historical-version-unavailable',
      reason: 'historical-version-unavailable',
      pageCount: 0,
      itemCount: 0,
      requestCount: 1,
      query: { family: 'confluence-page' },
      truncated: false,
      serverHasMore: false,
      continuation: null,
      nextAction: null,
      contentDigests: [],
      scope: {
        caseKeys: ['TEST-0001'],
        sourceKeys: ['SRC-1000'],
        complete: false,
        missingDimensions: ['confluence-page'],
      },
    })
    const missing = receipt({
      sourceKind: 'product-manifest',
      status: 'not-attempted',
      reason: 'adapter-unavailable',
      pageCount: 0,
      itemCount: 0,
      serverHasMore: null,
      truncated: false,
      query: null,
      requestCount: 0,
      continuation: null,
      nextAction: 'supply-product-manifest-adapter',
      contentDigests: [],
      resultingFields: [],
      scope: {
        caseKeys: ['TEST-0001'],
        sourceKeys: ['SRC-1000'],
        complete: false,
        missingDimensions: ['product-manifest', 'affectedArtifact'],
      },
    })
    const field = (fieldPath, sourceKind) => ({ fieldPath, sourceKind })
    const ready = deriveAcquisitionReadiness([complete], {
      fields: [field('churnFeatures', 'github-pr')],
      metrics: METRICS,
      release: RELEASE,
    })
    expect(ready.input.readiness.status).toBe('captured-complete')
    expect(ready.input.readiness.receiptIds).toEqual([complete.receiptId])
    expect(ready.input.readiness.mappingVersion).toBe(SCHEMA)
    expect(ready.input.metrics).toEqual(METRICS)
    expect(ready.input.release).toEqual(RELEASE)
    expect(ready.input.readiness.status).not.toBe('computed')
    expect(ready.input.metrics[0].status).toBe('computed')
    expect(ready.input.release.availability).toBe('full-inventory')
    expect(deriveAcquisitionReadiness([truncated], {
      fields: [field('comments', 'jira-comments')],
    }).input.readiness.status).toBe('captured-partial')
    expect(deriveAcquisitionReadiness([noResults], {
      fields: [field('findings', 'jira-issue')],
    }).input.readiness.status).toBe('unavailable-after-search')
    expect(deriveAcquisitionReadiness([denied], {
      fields: [field('search', 'github-search')],
    }).input.readiness.status).toBe('blocked')
    expect(deriveAcquisitionReadiness([historical], {
      fields: [field('plans', 'confluence-page')],
    }).input.readiness.status).toBe('unavailable-after-search')
    expect(deriveAcquisitionReadiness([missing], {
      fields: [field('census', 'product-manifest')],
    }).input.readiness.status).toBe('not-attempted')
    expect(deriveAcquisitionReadiness([], {
      fields: [field('census', 'product-manifest')],
    }).input.readiness.status).toBe('not-attempted')
    const mixed = deriveAcquisitionReadiness(
      [complete, truncated, noResults, denied, historical, missing],
      {
        fields: [
          field('churnFeatures', 'github-pr'),
          field('comments', 'jira-comments'),
          field('findings', 'jira-issue'),
          field('search', 'github-search'),
          field('plans', 'confluence-page'),
          field('census', 'product-manifest'),
        ],
        metrics: METRICS,
        release: RELEASE,
      },
    )
    expect(mixed.input.readiness.status).toBe('not-attempted')
    expect(mixed.input.readiness.receiptIds).toEqual([
      complete.receiptId, truncated.receiptId, noResults.receiptId,
      denied.receiptId, historical.receiptId, missing.receiptId,
    ])
    expect(mixed.input.readiness.limiting.map((row) => row.status).sort()).toEqual([
      'blocked', 'captured-partial', 'not-attempted', 'unavailable-after-search',
      'unavailable-after-search',
    ])
    expect(mixed.input.metrics[0].status).toBe('computed')
    expect(mixed.input.release.availability).toBe('full-inventory')
    const tampered = { ...complete, receiptId: 'f'.repeat(64) }
    expect(() => deriveAcquisitionReadiness([tampered], {
      fields: [field('churnFeatures', 'github-pr')],
    })).toThrow()
    const deferred = deriveAcquisitionReadiness([], {
      metricId: 'customer-first-discovery-share',
      fields: [],
      metrics: [{ metricId: 'customer-first-discovery-share', status: 'deferred' }],
      release: RELEASE,
    })
    expect(deferred.input.readiness.status).toBe('deferred')
    expect(deferred.input.metrics[0].status).toBe('deferred')
    expect(deferred.input.release.availability).toBe('full-inventory')
  })
})
