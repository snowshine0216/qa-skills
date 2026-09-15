const SCHEMA = 'customer-defect-trends-historical-source/v1'
const KINDS = new Set(['planner', 'confluence', 'portal', 'xmind'])
const SOURCE_KINDS = new Set(['feature', 'defect', 'other'])
const STATES = new Set([
  'captured', 'not-found-in-scope', 'permission-denied', 'unreachable', 'truncated',
  'historical-version-unavailable', 'unsupported-format', 'identity-unresolved', 'not-attempted',
])
const fail = (message) => { throw new Error(message) }
const listed = (value) => (Array.isArray(value) ? value : [])
const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value)

export function validateHistoricalSource(source) {
  if (!isObject(source) || source.schemaVersion !== SCHEMA) fail('invalid historical source schema')
  const identity = source.identity
  if (!isObject(identity) || !KINDS.has(identity.kind)) fail('invalid historical identity')
  if (source.sourceKind != null && !SOURCE_KINDS.has(source.sourceKind)) fail('invalid sourceKind')
  if (!STATES.has(source.acquisitionStatus)) fail('invalid acquisitionStatus')
  if (!Array.isArray(source.receiptIds)) fail('receiptIds must be an array')
  if (!isObject(source.scope) || typeof source.scope.complete !== 'boolean') fail('invalid scope')
  if (source.provenance?.versionAvailableAt != null) {
    if (identity.availableAt != null && source.provenance.versionAvailableAt !== identity.availableAt) {
      fail('versionAvailableAt must equal identity.availableAt')
    }
  }
  return source
}

export function buildHistoricalSource(input = {}) {
  const identity = { ...(input.identity ?? {}) }
  const provenance = {
    pageCreatedAt: input.provenance?.pageCreatedAt ?? null,
    versionAvailableAt: input.provenance?.versionAvailableAt ?? identity.availableAt ?? null,
    versionEvidenceIds: listed(input.provenance?.versionEvidenceIds),
    commentId: input.provenance?.commentId ?? null,
    locator: input.provenance?.locator ?? null,
  }
  const content = input.content == null ? null : {
    format: input.content.format,
    text: input.content.text ?? null,
    digest: input.content.digest ?? null,
    byteLength: input.content.byteLength ?? 0,
    extractionStatus: input.content.extractionStatus ?? 'not-attempted',
    assertions: listed(input.content.assertions).map((row) => ({ ...row })),
  }
  return validateHistoricalSource({
    schemaVersion: SCHEMA,
    identity,
    sourceKind: input.sourceKind ?? null,
    sourceKey: input.sourceKey ?? null,
    receiptIds: listed(input.receiptIds),
    acquisitionStatus: input.acquisitionStatus,
    reason: input.reason ?? null,
    nextAction: input.nextAction ?? null,
    content,
    provenance,
    scope: {
      inspectedLocators: listed(input.scope?.inspectedLocators),
      skippedLocators: listed(input.scope?.skippedLocators),
      listingRows: input.scope?.listingRows ?? 0,
      contentReads: input.scope?.contentReads ?? 0,
      pageCount: input.scope?.pageCount ?? 0,
      requestCount: input.scope?.requestCount ?? 0,
      continuation: input.scope?.continuation ?? null,
      complete: input.scope?.complete === true,
    },
  })
}

export function notAttemptedHistoricalSource({
  kind, origin, id, sourceKind, sourceKey, reason, nextAction, now,
} = {}) {
  return buildHistoricalSource({
    identity: { kind, origin, id, version: null, digest: null, retrievedAt: now, availableAt: null },
    sourceKind, sourceKey, receiptIds: [], acquisitionStatus: 'not-attempted', reason, nextAction,
    content: null,
    provenance: { pageCreatedAt: null, versionAvailableAt: null, versionEvidenceIds: [] },
    scope: {
      inspectedLocators: [], skippedLocators: [], listingRows: 0, contentReads: 0,
      pageCount: 0, requestCount: 0, continuation: null, complete: false,
    },
  })
}

export function historicalScenarios(collected) {
  return (collected.historicalSources ?? []).flatMap((source) => (
    (source.content?.assertions ?? []).map((row) => ({
      id: row.assertionId,
      assertionId: row.assertionId,
      title: row.title,
      expectedResult: row.expectedResult,
      kind: source.identity?.kind ?? 'historical',
      locator: row.locator,
      planId: source.identity?.id ?? null,
    }))
  ))
}

export function toPublicSource(row) {
  return {
    identity: row.identity,
    completeness: row.completeness,
    ...(row.sourceKind != null ? { sourceKind: row.sourceKind } : {}),
    ...(row.content != null ? { content: row.content } : {}),
    ...(row.text != null ? { text: row.text } : {}),
    ...(row.scenarios ? { scenarios: row.scenarios } : {}),
  }
}
