import { redactCredentials } from '../sanitize/credentials.mjs'
import { stripPii } from '../sanitize/pii.mjs'
import { canonicalJson } from '../classification/digest.mjs'
import { freezeDeep } from './coverageCellIdentity.mjs'
import { sha256Hex } from './identity.mjs'

const IDENTITY_KEYS = new Set([
  'id', 'assertionRef', 'attemptRef', 'assertionIds', 'attemptIds', 'requirementCellId',
  'caseScopeId', 'evidenceIds', 'planRef', 'requirementId', 'assertionId', 'complaintKey',
  'schemaVersion', 'sourceDigest', 'projectionDigest', 'checkId', 'cellId', 'changeId',
  'digest', 'version', 'attemptRef', 'requirementCellId',
])

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi

export function sanitizeEvidenceText(text, names = []) {
  return stripPii(redactCredentials(String(text).replace(EMAIL, '[REDACTED]')).text, names)
}

function sanitizeValue(value, names) {
  if (typeof value === 'string') return sanitizeEvidenceText(value, names)
  if (Array.isArray(value)) return value.map((item) => sanitizeValue(item, names))
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, sanitizeValue(item, names)]),
    )
  }
  return value
}

export function sanitizeLookup(lookup, names = []) {
  if (lookup == null || typeof lookup !== 'object' || Array.isArray(lookup)) {
    return sanitizeValue(lookup, names)
  }
  const { familyAcquisitions: _family, acquisitionProvenance: _provenance, ...rest } = lookup
  const next = rest.executionSearch == null
    ? rest
    : { ...rest, executionSearch: projectExecutionSearch(rest.executionSearch) }
  return sanitizeValue(next, names)
}

const EXECUTION_SEARCH_SCHEMA = 'cdt-historical-search-provenance/v1'
const PUBLIC_SEARCH_KEYS = Object.freeze([
  'schemaVersion', 'status', 'reason', 'complete', 'inventoryComplete', 'truncated',
  'scope', 'limits', 'requestCount', 'pageCount', 'itemCount', 'contentDigests',
])
const HEX_ID = /^[a-f0-9]{64}$/

function listed(value) {
  return Array.isArray(value) ? value : []
}

function opaqueId(value) {
  if (value == null) return null
  const text = String(value)
  return HEX_ID.test(text) ? text : sha256Hex(text)
}

function countOrNull(value) {
  if (value == null) return null
  if (!Number.isInteger(value) || value < 0) return null
  return value
}

function projectDigest(row) {
  return {
    representation: row?.representation ?? 'local-file',
    contentDigest: row?.contentDigest ?? null,
    byteLength: row?.byteLength ?? 0,
    wireBytesDigest: null,
    sanitizedDerivativeDigest: row?.sanitizedDerivativeDigest ?? null,
  }
}

function emptyScope(missingDimensions) {
  return {
    featureKey: null, sourceRootIds: [], inspectedRunIds: [], skippedRunIds: [], missingDimensions,
  }
}

function notAttemptedSearch() {
  return {
    schemaVersion: EXECUTION_SEARCH_SCHEMA,
    status: 'not-attempted',
    reason: 'execution-search-not-attempted',
    complete: false,
    inventoryComplete: false,
    truncated: false,
    scope: emptyScope(['execution-source']),
    limits: { maxRuns: null, maxFiles: null },
    requestCount: 0,
    pageCount: 0,
    itemCount: 0,
    contentDigests: [],
  }
}

function telemetryUnavailableSearch() {
  return {
    schemaVersion: EXECUTION_SEARCH_SCHEMA,
    status: 'identity-unresolved',
    reason: 'search-telemetry-unavailable',
    complete: false,
    inventoryComplete: false,
    truncated: false,
    scope: emptyScope(['execution-search-telemetry']),
    limits: { maxRuns: null, maxFiles: null },
    requestCount: null,
    pageCount: null,
    itemCount: null,
    contentDigests: [],
  }
}

function isLegacyEmpty(input) {
  return input.status == null && input.truncated == null && input.complete == null
    && input.reason == null && input.scope == null && input.requestCount == null
}

function normalizeScope(scope) {
  if (scope == null) return emptyScope(['execution-search-scope'])
  return {
    featureKey: scope.featureKey ?? null,
    sourceRootIds: listed(scope.sourceRootIds).map(opaqueId).filter(Boolean),
    inspectedRunIds: listed(scope.inspectedRunIds).map(opaqueId).filter(Boolean),
    skippedRunIds: listed(scope.skippedRunIds).map(opaqueId).filter(Boolean),
    missingDimensions: listed(scope.missingDimensions),
  }
}

export function normalizeExecutionSearch(input) {
  if (input == null) return notAttemptedSearch()
  if (isLegacyEmpty(input)) return telemetryUnavailableSearch()
  const truncated = input.truncated === true || input.status === 'truncated'
  return {
    schemaVersion: EXECUTION_SEARCH_SCHEMA,
    status: truncated ? 'truncated' : (input.status ?? 'identity-unresolved'),
    reason: truncated ? (input.reason ?? 'truncated') : (input.reason ?? 'search-telemetry-unavailable'),
    complete: truncated ? false : input.complete === true,
    inventoryComplete: truncated ? false : input.inventoryComplete === true,
    truncated,
    scope: normalizeScope(input.scope),
    limits: {
      maxRuns: countOrNull(input.limits?.maxRuns),
      maxFiles: countOrNull(input.limits?.maxFiles),
    },
    requestCount: countOrNull(input.requestCount) ?? (Object.hasOwn(input, 'requestCount') ? input.requestCount : null),
    pageCount: Object.hasOwn(input, 'pageCount') ? countOrNull(input.pageCount) : null,
    itemCount: Object.hasOwn(input, 'itemCount') ? countOrNull(input.itemCount) : null,
    contentDigests: listed(input.contentDigests).map(projectDigest),
  }
}

export function validateProjectedExecutionSearch(value) {
  if (value?.truncated === true && (value.complete === true || value.inventoryComplete === true)) {
    throw new Error('invalid execution search completeness')
  }
  return value
}

export function projectExecutionSearch(input) {
  const normalized = normalizeExecutionSearch(input)
  return freezeDeep(Object.fromEntries(PUBLIC_SEARCH_KEYS.map((key) => [key, normalized[key]])))
}

function projectValue(value, names, key = null) {
  if (IDENTITY_KEYS.has(key)) return value
  if (typeof value === 'string') return sanitizeEvidenceText(value, names)
  if (Array.isArray(value)) return value.map((item) => projectValue(item, names, key))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([child, item]) => (
      [child, projectValue(item, names, child)]
    )))
  }
  return value
}

export function projectStructuredLookupV2({ source = {}, names = [] } = {}) {
  const sourceDigest = sha256Hex(canonicalJson(source))
  const { content: _omitted, ...rest } = source
  const derivative = { ...projectValue(rest, names), sourceDigest }
  return freezeDeep({
    ...derivative,
    projectionDigest: sha256Hex(canonicalJson(derivative)),
  })
}
