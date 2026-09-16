import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from './identity.mjs'

export const ACQUISITION_RECEIPT_SCHEMA = 'customer-defect-trends-acquisition-receipt/v1'
const HEX = /^[a-f0-9]{64}$/
const KINDS = Object.freeze([
  'jira-issue', 'jira-comments', 'github-search', 'github-pr', 'github-files',
  'lineage', 'fix-containment', 'product-manifest', 'feature-pr-inventory',
  'confluence-page', 'portal-plan', 'planner-plan', 'xmind-attachment', 'execution-source',
  'coverage-instrumentation', 'exposure-source',
])
const STATES = Object.freeze([
  'captured', 'not-found-in-scope', 'permission-denied', 'unreachable', 'truncated',
  'historical-version-unavailable', 'unsupported-format', 'identity-unresolved', 'not-attempted',
])
const COLLECTIONS = new Set(['jira-comments', 'github-search', 'github-files', 'feature-pr-inventory'])
const HISTORICAL_KINDS = new Set([
  'confluence-page', 'portal-plan', 'planner-plan', 'xmind-attachment', 'execution-source',
])
const fail = (message) => { throw new Error(message) }
const listed = (value) => (Array.isArray(value) ? value : [])
const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value)

export function receiptMaterial(receipt) {
  const { receiptId: _ignored, ...rest } = receipt ?? {}
  return rest
}

export function receiptDigest(receipt) {
  return sha256Hex(canonicalJson(receiptMaterial(receipt)))
}

function assertComplete(receipt) {
  if (receipt.scope?.complete !== true) return
  if (receipt.truncated === true || receipt.continuation != null || receipt.serverHasMore === true) {
    fail('complete scope cannot retain continuation')
  }
  if (receipt.itemCount === 0 && COLLECTIONS.has(receipt.sourceKind)) {
    fail('empty collection is not complete by itself')
  }
}

function assertNotAttempted(receipt) {
  if (receipt.status !== 'not-attempted') return
  if (receipt.query != null) fail('not-attempted query must be null')
  if (receipt.requestCount !== 0) fail('not-attempted requestCount must be 0')
}

function assertPrLink(receipt) {
  if (receipt.sourceKind !== 'github-pr') return
  const fields = listed(receipt.resultingFields)
  if (fields.includes('affectedArtifact') || fields.includes('causalProof')) {
    fail('discovered PR link cannot list affectedArtifact or causalProof')
  }
}

function assertDigests(receipt) {
  for (const row of listed(receipt.contentDigests)) {
    if (row.wireBytesDigest != null) fail('wireBytesDigest must be null for canonical captures')
    if (!HEX.test(row.contentDigest)) fail('invalid contentDigest')
  }
}

function measuredCount(input, field) {
  if (!HISTORICAL_KINDS.has(input.sourceKind)) return input[field] ?? 0
  if (Object.hasOwn(input, field)) {
    const value = input[field]
    if (value === null) return null
    if (!Number.isInteger(value) || value < 0) fail(`invalid ${field}`)
    return value
  }
  if (field === 'requestCount' && input.status === 'not-attempted') return 0
  return null
}

export function validateAcquisitionReceipt(receipt) {
  if (!isObject(receipt) || receipt.schemaVersion !== ACQUISITION_RECEIPT_SCHEMA) fail('invalid acquisition schema')
  if (!HEX.test(receipt.receiptId) || receipt.receiptId !== receiptDigest(receipt)) fail('invalid receiptId')
  if (!KINDS.includes(receipt.sourceKind) || !STATES.includes(receipt.status)) fail('invalid kind or status')
  if (!isObject(receipt.scope) || !Array.isArray(receipt.scope.missingDimensions)) fail('invalid scope')
  if (!Array.isArray(receipt.contentDigests) || !Array.isArray(receipt.dependentCaseKeys)) fail('invalid lists')
  if (!Array.isArray(receipt.resultingFields)) fail('resultingFields must be an array')
  assertComplete(receipt)
  assertNotAttempted(receipt)
  assertPrLink(receipt)
  assertDigests(receipt)
  return receipt
}

export function buildAcquisitionReceipt(input = {}) {
  const receipt = {
    schemaVersion: ACQUISITION_RECEIPT_SCHEMA,
    sourceKind: input.sourceKind,
    sourceLocator: input.sourceLocator ?? null,
    scope: {
      caseKeys: listed(input.scope?.caseKeys),
      sourceKeys: listed(input.scope?.sourceKeys),
      complete: input.scope?.complete === true,
      missingDimensions: listed(input.scope?.missingDimensions),
    },
    query: input.query ?? null,
    requestedVersion: input.requestedVersion ?? null,
    resolvedVersion: input.resolvedVersion ?? null,
    startedAt: input.startedAt ?? null,
    finishedAt: input.finishedAt ?? null,
    status: input.status,
    reason: input.reason ?? null,
    pageCount: measuredCount(input, 'pageCount'),
    itemCount: measuredCount(input, 'itemCount'),
    serverHasMore: input.serverHasMore ?? null,
    truncated: input.truncated === true,
    limits: { ...(input.limits ?? {}) },
    contentDigests: listed(input.contentDigests).map((row) => ({ ...row })),
    dependentCaseKeys: listed(input.dependentCaseKeys),
    adapterVersion: input.adapterVersion ?? 'case-acquisition-sources/v1',
    nextAction: input.nextAction ?? null,
    requestCount: measuredCount(input, 'requestCount'),
    continuation: input.continuation ?? null,
    resultingFields: listed(input.resultingFields),
  }
  return validateAcquisitionReceipt({ ...receipt, receiptId: receiptDigest(receipt) })
}

function digestOf(capture) {
  if (capture == null) return []
  return [{
    representation: capture.representation, contentDigest: capture.contentDigest,
    byteLength: capture.byteLength, wireBytesDigest: null,
    sanitizedDerivativeDigest: capture.sanitizedDerivativeDigest ?? null,
  }]
}

function issueReceipts({ keys, sourceKeys, cache, lineageRows, limits, clock }) {
  const dependents = (identity) => lineageRows
    .filter((row) => row.key === identity || row.source?.id === identity)
    .map((row) => row.key)
  return [...new Set([...keys, ...sourceKeys])].map((key) => {
    const row = cache.get(`jira-issue::${key}`)
    const cases = dependents(key)
    return buildAcquisitionReceipt({
      sourceKind: 'jira-issue', sourceLocator: { kind: 'jira-issue', key },
      scope: { caseKeys: cases, sourceKeys: [key], complete: row?.limit !== true, missingDimensions: [] },
      query: { method: 'getIssue', key }, status: row?.limit ? 'truncated' : 'captured', reason: null,
      pageCount: 1, itemCount: row?.issue ? 1 : 0, serverHasMore: false, truncated: row?.limit === true,
      limits, contentDigests: digestOf(row?.capture),
      dependentCaseKeys: cases.length > 0 ? cases : keys.filter((item) => item === key),
      nextAction: null, requestCount: row?.reused ? 0 : 1, continuation: null,
      resultingFields: ['summary', 'description', 'sourceId'], ...clock,
    })
  })
}

function searchReceipt({ search, keys, sourceKeys, limits, clock, owner, repo }) {
  if (search == null) return []
  const truncated = search.incomplete_results === true || search.serverHasMore === true || search.limit === true
  return [buildAcquisitionReceipt({
    sourceKind: 'github-search', sourceLocator: { kind: 'github-search', key: sourceKeys[0] },
    scope: {
      caseKeys: keys, sourceKeys, complete: truncated !== true && (search.itemCount ?? search.items?.length ?? 0) > 0,
      missingDimensions: truncated ? ['github-search-remainder'] : [],
    },
    query: { q: `${sourceKeys[0]} is:pr repo:${owner}/${repo}` },
    status: truncated ? 'truncated' : 'captured', reason: truncated ? 'search-incomplete' : null,
    pageCount: 1, itemCount: search.itemCount ?? search.items?.length ?? 0,
    serverHasMore: search.serverHasMore ?? search.incomplete_results === true, truncated, limits,
    contentDigests: digestOf(search.capture), dependentCaseKeys: keys,
    nextAction: truncated ? { nextPage: 2 } : null, requestCount: search.reused ? 0 : 1,
    continuation: truncated ? { nextPage: 2 } : null, resultingFields: ['candidatePrLinks'], ...clock,
  })]
}

export function collectAcquisitionReceipts(input) {
  return [
    ...issueReceipts(input),
    ...searchReceipt({ search: input.searches[0], ...input }),
    buildAcquisitionReceipt({
      sourceKind: 'product-manifest', sourceLocator: null, status: 'not-attempted', reason: 'adapter-unavailable',
      scope: {
        caseKeys: input.keys, sourceKeys: input.sourceKeys, complete: false,
        missingDimensions: ['product-manifest', 'affectedArtifact'],
      },
      query: null, pageCount: 0, itemCount: 0, serverHasMore: null, truncated: false, limits: input.limits,
      contentDigests: [], dependentCaseKeys: input.keys, nextAction: 'supply-product-manifest-adapter',
      requestCount: 0, continuation: null, resultingFields: [], ...input.clock,
    }),
  ]
}
