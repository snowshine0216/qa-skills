import { freezeDeep } from '../evidence/coverageCellIdentity.mjs'
import { buildCoverageAnalyticsInput } from '../evidence/coverageAnalytics.mjs'
import {
  ANALYTICS_INPUT_SCHEMA,
  buildMetricScope,
  validateAnalyticsInput,
} from './inputContract.mjs'
import { METRIC_DEFINITION_VERSION } from './schema.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function fieldRow(row) {
  return {
    fieldPath: row.fieldPath,
    sourceKind: row.sourceKind ?? null,
    sourceId: row.sourceId ?? null,
    digest: row.digest ?? null,
    receiptIds: listed(row.receiptIds),
    scope: row.scope ?? null,
    complete: row.complete === true,
  }
}

function prRows(captures) {
  return listed(captures).map((capture) => fieldRow({
    fieldPath: 'churnFeatures',
    sourceKind: capture.sourceKind ?? 'github-pr',
    sourceId: capture.sourceId,
    digest: capture.digest,
    receiptIds: capture.receiptIds,
    scope: capture.scope ?? capture.receipt?.scope ?? null,
    complete: capture.complete === true || capture.receipt?.scope?.complete === true,
  }))
}

function coveragePart(testEvidence, policy) {
  const adapted = buildCoverageAnalyticsInput({
    testEvidence: testEvidence ?? {},
    sourceIdentity: policy.sourceIdentity,
  })
  const receiptIds = listed(testEvidence?.acquisitionReceiptIds)
  const rows = listed(adapted.coverageScopes).map((scope) => fieldRow({
    fieldPath: 'coverage',
    sourceKind: 'execution-source',
    sourceId: scope.evidenceScopeId,
    digest: scope.evidenceScopeId,
    receiptIds,
    scope: {
      evidenceScopeId: scope.evidenceScopeId,
      memberIds: scope.memberIds,
      caseKeys: scope.caseKeys,
    },
    complete: adapted.coverageScopes.length === 1,
  }))
  return { adapted, rows }
}

function featurePart(features) {
  const keys = listed(features).map((row) => row?.key ?? row?.featureKey).filter(Boolean)
  if (keys.length === 0) {
    return { census: null, rows: [], missingRequirements: [] }
  }
  return {
    census: {
      status: 'uncertified',
      reason: 'feature-inventory-is-not-delivery-census',
      changes: [],
    },
    rows: [fieldRow({
      fieldPath: 'census',
      sourceKind: 'feature-pr-inventory',
      sourceId: 'feature-inventory',
      complete: false,
    })],
    missingRequirements: [{
      reason: 'feature-inventory-is-not-delivery-census',
      fieldPath: 'census',
      population: keys,
    }],
  }
}

function sourceDigestsOf(sourceFieldMap) {
  return Object.fromEntries(
    sourceFieldMap.filter((row) => row.digest).map((row) => [row.fieldPath, row.digest]),
  )
}

export function assembleEvidenceAnalyticsInput(captures = {}, policy = {}) {
  const prCaptures = listed(captures.prCaptures ?? captures.prs)
  const coverage = coveragePart(captures.testEvidence, policy)
  const features = featurePart(captures.features)
  const sourceFieldMap = [...prRows(prCaptures), ...coverage.rows, ...features.rows]
  const assembled = {
    schemaVersion: ANALYTICS_INPUT_SCHEMA,
    definitionVersion: policy.definitionVersion ?? METRIC_DEFINITION_VERSION,
    populationPolicy: policy.populationPolicy ?? 'released-change-census',
    productScope: policy.productScope ?? null,
    surfacePolicy: policy.surfacePolicy ?? null,
    surfaceMemberships: listed(policy.surfaceMemberships),
    window: policy.window ?? null,
    census: features.census,
    coverage: coverage.adapted.coverage,
    coverageScopes: coverage.adapted.coverageScopes,
    aggregateCoverageStatus: coverage.adapted.aggregateCoverageStatus,
    matrixCells: coverage.adapted.matrixCells,
    churnFeatures: prCaptures.map((capture) => capture.body ?? capture.pr ?? capture),
    sourceFieldMap,
    sourceDigests: sourceDigestsOf(sourceFieldMap),
  }
  const scope = buildMetricScope({ ...assembled, ...policy })
  const validated = validateAnalyticsInput({ ...assembled, ...policy })
  return freezeDeep({
    input: {
      ...assembled,
      scopeDigest: scope.scopeDigest,
      eligibleScope: validated.input.eligibleScope,
    },
    exclusions: validated.exclusions,
    missingRequirements: [...validated.missingRequirements, ...features.missingRequirements],
  })
}
