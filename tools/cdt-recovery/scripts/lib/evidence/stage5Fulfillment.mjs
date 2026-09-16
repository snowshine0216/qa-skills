import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { METRIC_IDS } from '../../../../../skills/customer-defect-trends/scripts/lib/analytics/schema.mjs'

export const STAGE5_FULFILLMENT_SCHEMA = 'customer-defect-trends-stage5-fulfillment/v1'
const RELEASES = Object.freeze(['25.12', '25.11', '25.08'])
const DEFERRED = 'customer-first-discovery-share'
const HASH = /^[a-f0-9]{64}$/
const listed = (value) => (Array.isArray(value) ? value : [])
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E5.1', expected, actual })

export function safeFulfillmentPath(value) {
  return typeof value === 'string' && value.length > 0 && !posix.isAbsolute(value)
    && !value.includes('\\') && !value.split('/').includes('..') && posix.normalize(value) === value
}

function readJson(readArtifact, path) {
  if (!safeFulfillmentPath(path)) return { issues: [issue('UNSAFE_ARTIFACT_PATH', 'root-confined relative path', path)], value: null }
  try {
    return { value: JSON.parse(Buffer.from(readArtifact(path)).toString('utf8')), bytes: readArtifact(path) }
  } catch (error) {
    return { issues: [issue('ARTIFACT_BYTES_MISSING', path, error?.message ?? String(error))], value: null }
  }
}

function hashAt(readArtifact, path, expected) {
  if (!safeFulfillmentPath(path)) return [issue('UNSAFE_ARTIFACT_PATH', 'root-confined relative path', path)]
  try {
    const actual = digest(readArtifact(path))
    if (HASH.test(expected ?? '') && actual === expected) return []
    return [issue('TAMPERED_SOURCE_DIGEST', expected, actual)]
  } catch (error) {
    return [issue('ARTIFACT_BYTES_MISSING', path, error?.message ?? String(error))]
  }
}

function sameIds(left, right) {
  return JSON.stringify([...listed(left)].sort()) === JSON.stringify([...listed(right)].sort())
}

function rowKey(row) {
  return `${row.metricId}@${row.release}`
}

function expectedKeys() {
  return METRIC_IDS.flatMap((metricId) => RELEASES.map((release) => `${metricId}@${release}`))
}

function limitationAccepted(fulfillment, row) {
  return listed(fulfillment.limitations).some((item) => item.metricId === row.metricId && item.release === row.release
    && (item.acceptance === 'accepted' || item.status === 'accepted-with-evidence-limit')
    && typeof (item.userRef ?? item.userMessageRef) === 'string' && item.userRef !== '')
}

function membershipIssues(row, readArtifact) {
  const loaded = readJson(readArtifact, row.memberships?.path)
  if (loaded.issues) return loaded.issues
  const actual = digest(loaded.bytes)
  if (actual !== row.memberships?.digest) return [issue('TAMPERED_SOURCE_DIGEST', row.memberships?.digest, actual)]
  if (!sameIds(row.memberships?.denominatorIds, loaded.value?.denominatorIds)) {
    return [issue('INVENTED_DENOMINATOR', loaded.value?.denominatorIds, row.memberships?.denominatorIds)]
  }
  return []
}

function sourceIssues(row, readArtifact) {
  if (row.metricId === DEFERRED) return []
  return listed(row.sourceAttempts).flatMap((attempt) => {
    const hashed = hashAt(readArtifact, attempt.path, attempt.digest)
    if (hashed.length) return hashed
    if (row.fieldSourceDigests?.census && row.fieldSourceDigests.census !== attempt.digest) {
      return [issue('TAMPERED_SOURCE_DIGEST', attempt.digest, row.fieldSourceDigests.census)]
    }
    return hashAt(readArtifact, attempt.path, row.fieldSourceDigests?.census)
  })
}

function readinessIssues(fulfillment, row) {
  if (row.metricId === DEFERRED) return []
  if (row.readiness?.status === 'not-attempted' || listed(row.sourceAttempts).some((item) => item.status === 'not-attempted')) {
    return [issue('MANDATORY_NOT_ATTEMPTED', 'captured or accepted limitation', row)]
  }
  if (row.readiness?.status === 'unavailable-after-search' && !limitationAccepted(fulfillment, row)) {
    return [issue('UNACCEPTED_UNAVAILABLE_LIMIT', 'accepted limitation with user reference', row.limitations ?? fulfillment.limitations)]
  }
  return []
}

function pinIssues(row, readArtifact) {
  return [
    ...hashAt(readArtifact, row.apiPin?.path, row.apiPin?.sha256),
    ...hashAt(readArtifact, row.uiPin?.path, row.uiPin?.sha256),
  ]
}

function comparisonIssues(fulfillment, readArtifact) {
  return listed(fulfillment.comparisons).flatMap((row) => {
    const eligibility = row.uncertainty?.eligibility ?? row.eligibility
    if (eligibility?.status === 'not-evaluable') {
      return eligibility.reason === 'inference-not-eligible' ? []
        : [issue('MISMATCHED_POPULATION', { status: 'not-evaluable', reason: 'inference-not-eligible' }, eligibility)]
    }
    const loaded = readJson(readArtifact, row.populationPath)
    if (loaded.issues) return loaded.issues
    if (digest(loaded.bytes) !== row.populationDigest) return [issue('TAMPERED_SOURCE_DIGEST', row.populationDigest, digest(loaded.bytes))]
    const cells = ['n11', 'n10', 'n01', 'n00']
    const mismatch = cells.some((cell) => !sameIds(row.cells?.[cell]?.ids, loaded.value?.[cell]))
    return mismatch ? [issue('MISMATCHED_POPULATION', loaded.value, row.cells)] : []
  })
}

export function validateStage5Fulfillment({ fulfillment, readArtifact } = {}) {
  if (fulfillment?.schemaVersion !== STAGE5_FULFILLMENT_SCHEMA) {
    return { valid: false, issues: [issue('INVALID_FULFILLMENT_SCHEMA', STAGE5_FULFILLMENT_SCHEMA, fulfillment?.schemaVersion)] }
  }
  const rows = listed(fulfillment.fulfillmentRows)
  const keys = rows.map(rowKey)
  const expected = expectedKeys()
  const missing = expected.filter((key) => !keys.includes(key))
  const duplicate = keys.filter((key, index) => keys.indexOf(key) !== index)
  const issues = [
    ...(missing.length ? [issue('MISSING_METRIC', expected, missing)] : []),
    ...(duplicate.length ? [issue('DUPLICATE_METRIC', 'unique metricId/release', duplicate)] : []),
    ...rows.flatMap((row) => [
      ...readinessIssues(fulfillment, row), ...sourceIssues(row, readArtifact),
      ...membershipIssues(row, readArtifact), ...pinIssues(row, readArtifact),
    ]),
    ...comparisonIssues(fulfillment, readArtifact),
  ]
  return { valid: issues.length === 0, issues }
}

function fulfillmentRef(receipt) {
  return listed(receipt?.artifacts).find((row) => row?.kind === 'fulfillment'
    || (typeof row?.path === 'string' && row.path.includes('fulfillment'))) ?? null
}

export function evaluateStage5FulfillmentEvidence({ stage, receipts, readArtifact } = {}) {
  if (String(stage?.id) !== '5') return { valid: true, issues: [] }
  const visuals = listed(receipts?.visualArtifacts)
  const left = fulfillmentRef(visuals.find((row) => row?.evidenceId === 'E5.1'))
  const right = fulfillmentRef(visuals.find((row) => row?.evidenceId === 'E5.2'))
  if (!left || !right) {
    return { valid: false, issues: [issue('MISSING_STAGE5_FULFILLMENT', 'E5.1 and E5.2 fulfillment artifact', { e51: left, e52: right })] }
  }
  if (left.path !== right.path || left.sha256 !== right.sha256) {
    return { valid: false, issues: [issue('STAGE5_FULFILLMENT_MISMATCH', left, right)] }
  }
  const hashed = hashAt(readArtifact, left.path, left.sha256)
  if (hashed.length) return { valid: false, issues: hashed }
  const loaded = readJson(readArtifact, left.path)
  if (loaded.issues) return { valid: false, issues: loaded.issues }
  return validateStage5Fulfillment({ fulfillment: loaded.value, readArtifact })
}
