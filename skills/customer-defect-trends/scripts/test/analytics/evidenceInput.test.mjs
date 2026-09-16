import { describe, expect, it } from 'vitest'
import { assembleEvidenceAnalyticsInput } from '../../lib/analytics/evidenceInput.mjs'
import { METRIC_DEFINITION_VERSION } from '../../lib/analytics/schema.mjs'
import { buildAcquisitionReceipt } from '../../lib/evidence/acquisitionReceipt.mjs'
import { buildCoverageCells } from '../../lib/evidence/coverageCells.mjs'
import { AS_OF, WINDOW_DAYS } from './fixtures/cohorts.mjs'
import {
  cellInput,
  CONTEXT,
  CUTOFF_AT,
  EARLY_CUTOFF_AT,
  PRODUCT,
  REQ_SOURCE,
  SOURCE_RELEASE,
  supportedAttempts,
} from '../evidence/fixtures/coverageCells.mjs'

const PR_SOURCE_ID = 'github-pr:mstr-kiai/web-dossier#42'
const PR_DIGEST = 'ab'.repeat(32)
const FEATURE_KEYS = Object.freeze(['FEAT-1', 'FEAT-2'])
const RECEIPT_IDS = Object.freeze(['rcpt-exec-1', 'rcpt-req-1'])

function testEvidenceFrom(input = cellInput()) {
  const built = buildCoverageCells(input)
  return {
    schemaVersion: 'customer-defect-trends-test-evidence/v1',
    requirementInventory: input.requirementInventory,
    plans: input.plans,
    ...built,
    cutoffAt: input.cutoffAt,
    caseKey: input.caseKey,
    product: input.product,
    context: input.context,
    sourceRelease: input.sourceRelease,
    executionSearch: input.executionSearch,
    acquisitionReceiptIds: input.acquisitionReceiptIds,
  }
}

function verifiedPrReceipt() {
  return buildAcquisitionReceipt({
    sourceKind: 'github-pr',
    sourceLocator: { kind: 'github-pr', key: PR_SOURCE_ID },
    scope: {
      caseKeys: ['BCIN-9446'],
      sourceKeys: ['SRC-1000'],
      complete: true,
      missingDimensions: [],
    },
    query: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
    status: 'captured',
    reason: null,
    pageCount: 1,
    itemCount: 1,
    serverHasMore: false,
    truncated: false,
    continuation: null,
    nextAction: null,
    requestCount: 1,
    startedAt: '2026-09-14T00:00:00.000Z',
    finishedAt: '2026-09-14T00:00:01.000Z',
    contentDigests: [{
      representation: 'canonical-provider-json/v1',
      contentDigest: PR_DIGEST,
      byteLength: 24,
      wireBytesDigest: null,
      sanitizedDerivativeDigest: null,
    }],
    resultingFields: ['candidatePrLinks'],
  })
}

describe('evidence analytics input', () => {
  it('retained evidence maps to calculator fields without inventing an independent census', () => {
    const prReceipt = verifiedPrReceipt()
    const first = testEvidenceFrom(cellInput({ cutoffAt: CUTOFF_AT }))
    const second = testEvidenceFrom(cellInput({
      cutoffAt: EARLY_CUTOFF_AT,
      product: { ...PRODUCT, version: '25.08' },
    }))
    const captures = {
      prCaptures: [{
        sourceId: PR_SOURCE_ID,
        sourceKind: 'github-pr',
        digest: PR_DIGEST,
        receiptIds: [prReceipt.receiptId],
        complete: true,
        body: { owner: 'mstr-kiai', repo: 'web-dossier', number: 42 },
      }],
      testEvidence: {
        schemaVersion: 'customer-defect-trends-test-evidence/v1',
        acquisitionReceiptIds: RECEIPT_IDS,
        groups: [
          { testEvidence: first, caseKey: 'BCIN-9446', cutoffAt: CUTOFF_AT, product: PRODUCT },
          {
            testEvidence: second, caseKey: 'BCIN-9122', cutoffAt: EARLY_CUTOFF_AT,
            product: { ...PRODUCT, version: '25.08' },
          },
        ],
      },
      features: FEATURE_KEYS.map((key) => ({ key })),
    }
    const policy = {
      definitionVersion: METRIC_DEFINITION_VERSION,
      populationPolicy: 'released-change-census',
      productScope: PRODUCT,
      surfacePolicy: { kind: 'explicit-membership' },
      surfaceMemberships: [],
      window: { days: WINDOW_DAYS, asOf: AS_OF, timeAnchor: 'artifact-delivery' },
      sourceIdentity: REQ_SOURCE,
      sourceRelease: SOURCE_RELEASE,
      configuration: CONTEXT.configuration,
    }
    const before = JSON.stringify(captures)
    const result = assembleEvidenceAnalyticsInput(captures, policy)
    expect(JSON.stringify(captures)).toBe(before)
    expect(result.input.coverage).toBeNull()
    expect(result.input.aggregateCoverageStatus).toBe('multiple-incompatible-scopes')
    expect(result.input.coverageScopes).toHaveLength(2)
    expect(result.input.coverageScopes[0].evidenceScopeId)
      .not.toBe(result.input.coverageScopes[1].evidenceScopeId)
    expect(result.input.census?.changes ?? []).toEqual([])
    expect(result.input.census?.status).not.toBe('certified')
    expect((result.input.census?.changes ?? []).map((row) => row.changeId))
      .not.toEqual(expect.arrayContaining([...FEATURE_KEYS]))
    expect(result.missingRequirements).toEqual(expect.arrayContaining([
      expect.objectContaining({
        fieldPath: 'census',
        reason: 'feature-inventory-is-not-delivery-census',
        population: [...FEATURE_KEYS],
      }),
    ]))
    expect(result.input.sourceFieldMap).toEqual(expect.arrayContaining([
      expect.objectContaining({
        fieldPath: 'churnFeatures',
        sourceKind: 'github-pr',
        sourceId: PR_SOURCE_ID,
        digest: PR_DIGEST,
        receiptIds: [prReceipt.receiptId],
      }),
      expect.objectContaining({
        fieldPath: 'coverage',
        sourceId: result.input.coverageScopes[0].evidenceScopeId,
        digest: result.input.coverageScopes[0].evidenceScopeId,
        receiptIds: [...RECEIPT_IDS],
      }),
      expect.objectContaining({
        fieldPath: 'coverage',
        sourceId: result.input.coverageScopes[1].evidenceScopeId,
        digest: result.input.coverageScopes[1].evidenceScopeId,
        receiptIds: [...RECEIPT_IDS],
      }),
      expect.objectContaining({
        fieldPath: 'census',
        sourceKind: 'feature-pr-inventory',
        complete: false,
      }),
    ]))
    const r1 = first.cells.find((cell) => cell.requirementId === 'R01')
    const check = result.input.coverageScopes[0].coverage.executedChecks
      .find((row) => row.scenarioId === r1.id)
    expect(check.id).toBe(supportedAttempts()[0].attemptRef)
    expect(result.input.coverageScopes[0].coverage.requirementCells.map((row) => row.requirementCellId).sort())
      .toEqual(first.cells.map((cell) => cell.requirementCellId).sort())
    expect(result.input.matrixCells.map((row) => row.cellId)).toEqual(expect.arrayContaining(
      first.cells.map((cell) => cell.id),
    ))
  })
})
