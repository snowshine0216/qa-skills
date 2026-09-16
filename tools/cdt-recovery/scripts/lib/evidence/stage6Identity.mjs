import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'

const HASH = /^[a-f0-9]{64}$/
const issue = (code, expected, actual) => ({
  code, requirementId: 'R15', evidenceId: 'E6.1', expected, actual,
})
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

function readBoundJson(path) {
  const bytes = readFileSync(path)
  return { value: JSON.parse(bytes.toString('utf8')), sha256: digest(bytes) }
}

export function prepareStage6Identity(input = {}) {
  if (!input.fulfillmentPath || !input.proofSearchPath || !input.outputPath) {
    return {
      valid: false,
      issues: [issue('INVALID_CAPTURE_IDENTITY', '--fulfillment --proof-search --output', input)],
      identity: null,
    }
  }
  try {
    const fulfillment = readBoundJson(input.fulfillmentPath)
    const proofSearch = readBoundJson(input.proofSearchPath)
    const identity = {
      schema: 'cdt-stage6-capture-identity/v1',
      candidateRevision: fulfillment.value.candidateRevision ?? fulfillment.sha256,
      staticSha: fulfillment.value.staticSha ?? fulfillment.sha256,
      snapshotId: fulfillment.value.snapshotId ?? 'stage6',
      bundleVersion: fulfillment.value.bundleVersion ?? 'stage6',
      reviewRevision: fulfillment.value.reviewRevision ?? 6,
      originContext: fulfillment.value.originContext ?? {
        snapshotId: fulfillment.value.snapshotId ?? 'stage6',
        reviewRevision: fulfillment.value.reviewRevision ?? 6,
      },
      fulfillmentDigest: fulfillment.sha256,
      proofSearchDigest: proofSearch.sha256,
    }
    writeFileSync(input.outputPath, `${JSON.stringify(identity, null, 2)}\n`)
    return { valid: true, issues: [], identity }
  } catch (error) {
    return {
      valid: false,
      issues: [issue('INVALID_CAPTURE_IDENTITY', 'readable fulfillment and proof dispositions', error?.message ?? String(error))],
      identity: null,
    }
  }
}

export function identityComplete(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value)
    && typeof value.candidateRevision === 'string'
    && HASH.test(value.staticSha ?? '')
    && typeof value.snapshotId === 'string'
    && typeof value.bundleVersion === 'string'
    && Number.isInteger(value.reviewRevision)
    && value.originContext != null
    && HASH.test(value.fulfillmentDigest ?? '')
    && HASH.test(value.proofSearchDigest ?? '')
}

export function readStage6Identity(path) {
  if (!path || !isAbsolute(path) || !existsSync(path)) {
    return { issues: [issue('MISSING_CAPTURE_IDENTITY', 'absolute identity JSON', path)] }
  }
  try {
    const value = JSON.parse(readFileSync(path, 'utf8'))
    return identityComplete(value)
      ? { value }
      : { issues: [issue('INVALID_CAPTURE_IDENTITY', 'stage6 identity fields', value)] }
  } catch {
    return { issues: [issue('INVALID_CAPTURE_IDENTITY', 'JSON identity object', path)] }
  }
}
