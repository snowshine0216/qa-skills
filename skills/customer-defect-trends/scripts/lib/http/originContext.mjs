import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { digestOf } from '../delivery/digest.mjs'

const CONTEXT_FIELDS = Object.freeze([
  'snapshotId', 'reviewRevision', 'lineageRevision', 'featureRelease',
  'bundleVersion', 'caseRevision', 'definitionVersion',
])
const DEFINITION = 'customer-origins/v1'
const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const BUCKETS = Object.freeze([
  'earlier-release', 'same-release', 'later-label', 'source-release-unknown', 'unknown',
])

const object = (value) => value != null && typeof value === 'object' && !Array.isArray(value)
const nullableString = (value) => value == null || typeof value === 'string'
const present = (value, key) => Object.hasOwn(value, key)
const safeSegment = (value) => value == null || (
  typeof value === 'string' && value !== ''
  && !value.includes('/') && !value.includes('\\') && !value.includes('..')
  && !/[\u0000-\u001f\u007f]/.test(value)
)

const invalid = () => ({ error: 'invalid_query' })

const single = (params, name) => {
  const values = params.getAll(name)
  if (values.length > 1) return invalid()
  if (values.length === 1 && values[0] === '') return invalid()
  return { value: values[0] }
}

const validContext = (value) => object(value)
  && CONTEXT_FIELDS.every((key) => present(value, key))
  && safeSegment(value.snapshotId)
  && (value.reviewRevision == null || Number.isInteger(value.reviewRevision))
  && nullableString(value.lineageRevision)
  && (value.featureRelease == null || isReleaseToken(value.featureRelease))
  && safeSegment(value.bundleVersion)
  && nullableString(value.caseRevision)
  && nullableString(value.definitionVersion)

function parseReportBuild(value) {
  if (value == null) return { reportBuild: null }
  if (value === 'unknown') return { reportBuild: null, reportBuildState: 'unknown' }
  if (!isReleaseToken(value)) return invalid()
  return { reportBuild: value }
}

function parseContextObject(encoded) {
  if (encoded == null) return { context: null }
  let context
  try { context = JSON.parse(encoded) } catch { return invalid() }
  return validContext(context) ? { context } : invalid()
}

function parseScalarContext({ snapshotId, reviewRevision, lineageRevision }) {
  const presentCount = [snapshotId, reviewRevision, lineageRevision].filter((value) => value != null).length
  if (presentCount === 0) return { context: null }
  if (presentCount !== 3) return invalid()
  const revision = Number(reviewRevision)
  if (!Number.isInteger(revision)) return invalid()
  return {
    context: {
      snapshotId, reviewRevision: revision, lineageRevision,
      featureRelease: null, bundleVersion: null, caseRevision: null, definitionVersion: DEFINITION,
    },
  }
}

function sameContext(left, right) {
  return CONTEXT_FIELDS.every((key) => left?.[key] === right?.[key])
}

function mergeContext(encoded, scalars) {
  const parsed = parseContextObject(encoded)
  if (parsed.error) return parsed
  const aliases = parseScalarContext(scalars)
  if (aliases.error) return aliases
  if (parsed.context && aliases.context && !sameContext(parsed.context, aliases.context)) return invalid()
  return { context: parsed.context ?? aliases.context ?? null }
}

function parseFilter({ bucket, sourceRelease }) {
  if (bucket != null && sourceRelease != null) return invalid()
  if (bucket != null && !BUCKETS.includes(bucket)) return invalid()
  if (sourceRelease != null && sourceRelease !== 'unknown' && !isReleaseToken(sourceRelease)) return invalid()
  if (bucket != null) return { filter: { bucket } }
  if (sourceRelease === 'unknown') return { filter: { sourceRelease: 'unknown', sourceReleaseState: 'unknown' } }
  if (sourceRelease != null) return { filter: { sourceRelease } }
  return { filter: {} }
}

function parseKey(value) {
  if (value == null) return { key: null }
  return KEY_PATTERN.test(value) ? { key: value } : invalid()
}

export function parseOriginRequest(url, { members = false } = {}) {
  const params = url.searchParams
  const reportBuild = single(params, 'reportBuild')
  const bucket = single(params, 'bucket')
  const sourceRelease = single(params, 'sourceRelease')
  const encoded = single(params, 'context')
  const snapshotId = single(params, 'snapshotId')
  const reviewRevision = single(params, 'reviewRevision')
  const lineageRevision = single(params, 'lineageRevision')
  const key = single(params, 'key')
  if ([reportBuild, bucket, sourceRelease, encoded, snapshotId, reviewRevision, lineageRevision, key]
    .some((item) => item.error)) return invalid()
  const scope = parseReportBuild(reportBuild.value)
  if (scope.error) return scope
  const filter = parseFilter({ bucket: bucket.value, sourceRelease: sourceRelease.value })
  if (filter.error) return filter
  const context = mergeContext(encoded.value, {
    snapshotId: snapshotId.value, reviewRevision: reviewRevision.value, lineageRevision: lineageRevision.value,
  })
  if (context.error) return context
  const selected = parseKey(key.value)
  if (selected.error) return selected
  if (members && context.context == null) return invalid()
  return {
    scope: { kind: 'report-build', ...scope },
    filter: filter.filter,
    context: context.context,
    key: selected.key,
  }
}

export function originInputDigest(entries) {
  const sorted = [...entries].toSorted((left, right) => {
    const byPath = String(left.path).localeCompare(String(right.path))
    return byPath !== 0 ? byPath : String(left.key ?? '').localeCompare(String(right.key ?? ''))
  })
  return digestOf(sorted.map((row) => ({ key: row.key ?? null, path: row.path, digest: row.digest })))
}

export function buildOriginContext({ snapshotId = null, reviewRevision = null, lineageRevision = null } = {}) {
  return Object.freeze({
    snapshotId, reviewRevision, lineageRevision,
    featureRelease: null, bundleVersion: null, caseRevision: null, definitionVersion: DEFINITION,
  })
}

export function validateOriginScopeReceipt({ receipt, snapshotId, activeKeys }) {
  const populationDigest = digestOf([...activeKeys].toSorted())
  if (receipt == null) return { valid: true, populationDigest }
  const builds = receipt.reportBuilds
  const validBuilds = Array.isArray(builds) && builds.every((value) => (
    value === 'unknown' || isReleaseToken(value)
  )) && builds.length === new Set(builds).size
  const valid = receipt.schemaVersion === 'customer-defect-trends-origin-scope/v1'
    && receipt.snapshotId === snapshotId && receipt.complete === true
    && validBuilds && receipt.populationDigest === populationDigest
  return { valid, populationDigest }
}

export { CONTEXT_FIELDS, DEFINITION, sameContext }
