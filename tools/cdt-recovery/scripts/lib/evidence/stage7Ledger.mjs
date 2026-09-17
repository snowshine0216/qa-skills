import { createHash } from 'node:crypto'
import { posix } from 'node:path'

export const STAGE7_LEDGER_SCHEMA = 'cdt-stage7-requirement-ledger/v1'
const IDS = Object.freeze(Array.from({ length: 15 }, (_, index) => `R${String(index + 1).padStart(2, '0')}`))
const DISPOSITIONS = new Set(['accepted', 'accepted-with-evidence-limit', 'open'])
const HASH = /^[a-f0-9]{64}$/
const USER_REF = /^user-message:/
const NOT_COLLECTED = 'not-collected'
const listed = (value) => Array.isArray(value) ? value : []
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const issue = (code, expected, actual, requirementId = 'R15') => ({
  code, requirementId, evidenceId: 'E7.1', expected, actual,
})

function safePath(path) {
  return typeof path === 'string' && path !== '' && !posix.isAbsolute(path)
    && !path.includes('\\') && !path.split('/').includes('..') && posix.normalize(path) === path
}

function readJson(readArtifact, ref) {
  if (!safePath(ref?.path)) return { issues: [issue('UNSAFE_ARTIFACT_PATH', 'root-confined relative path', ref?.path)] }
  try {
    const bytes = readArtifact(ref.path)
    const actual = digest(bytes)
    if (!HASH.test(ref.sha256 ?? '') || actual !== ref.sha256) {
      return { issues: [issue('TAMPERED_SOURCE_DIGEST', ref.sha256, actual)] }
    }
    return { value: JSON.parse(Buffer.from(bytes).toString('utf8')), bytes }
  } catch (error) {
    return { issues: [issue('ARTIFACT_BYTES_MISSING', ref?.path, error?.message ?? String(error))] }
  }
}

function ledgerRef(receipts) {
  return listed(receipts?.visualArtifacts).find((row) => row?.evidenceId === 'E7.1')
    ?.artifacts?.find((row) => row?.kind === 'requirement-ledger') ?? null
}

function notCollectedMarker(value) {
  if (value === NOT_COLLECTED) return true
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return value.status === NOT_COLLECTED || value.placeholder === NOT_COLLECTED
    || value.acquisition === NOT_COLLECTED || value.result === NOT_COLLECTED
}

function hasNotCollectedPlaceholder(row) {
  return notCollectedMarker(row?.acquisition) || notCollectedMarker(row?.collection)
    || notCollectedMarker(row?.collectionStatus) || notCollectedMarker(row?.evidence)
    || notCollectedMarker(row?.placeholder)
    || row?.sourceLimitation?.code === NOT_COLLECTED
    || row?.sourceLimitation?.code === 'live-snapshot-not-collected'
}

function receiptDigestIssues(limit, readArtifact, requirementId) {
  try {
    const actual = digest(readArtifact(limit.receiptPath))
    return actual === limit.sha256 ? []
      : [issue('TAMPERED_SOURCE_DIGEST', limit.sha256, actual, requirementId)]
  } catch (error) {
    return [issue('ARTIFACT_BYTES_MISSING', limit.receiptPath, error?.message ?? String(error), requirementId)]
  }
}

function limitationCitationIssues(row, readArtifact) {
  const ref = row.userDecisionRef
  const limit = row.sourceLimitation ?? {}
  const refIssue = typeof ref === 'string' && USER_REF.test(ref) ? []
    : [issue('UNACCEPTED_EVIDENCE_LIMIT', 'user-message:…', ref, row.requirementId)]
  if (!safePath(limit.receiptPath) || !HASH.test(limit.sha256 ?? '')) {
    return [...refIssue, issue(
      'UNACCEPTED_EVIDENCE_LIMIT', 'sourceLimitation receipt path + SHA-256', limit, row.requirementId,
    )]
  }
  return [...refIssue, ...receiptDigestIssues(limit, readArtifact, row.requirementId)]
}

function rowIssues(row, readArtifact) {
  const id = row?.requirementId
  if (!DISPOSITIONS.has(row?.disposition)) {
    return [issue('INVALID_LEDGER_DISPOSITION', [...DISPOSITIONS], row?.disposition, id)]
  }
  if (row.disposition === 'open') {
    return [issue('OPEN_LEDGER_ROW', 'accepted or accepted-with-evidence-limit', row, id)]
  }
  if (row.disposition === 'accepted' && hasNotCollectedPlaceholder(row)) {
    return [issue('NOT_COLLECTED_AS_ACCEPTED', 'accepted-with-evidence-limit + citation', row, id)]
  }
  return row.disposition === 'accepted-with-evidence-limit'
    ? limitationCitationIssues(row, readArtifact) : []
}

function identityIssues(rows) {
  const ids = rows.map((row) => row?.requirementId)
  return [
    ...IDS.filter((id) => !ids.includes(id)).map((id) => issue('MISSING_LEDGER_ROW', IDS, id, id)),
    ...ids.filter((id) => !IDS.includes(id)).map((id) => issue('EXTRA_LEDGER_ROW', IDS, id, id)),
    ...ids.filter((id, index) => IDS.includes(id) && ids.indexOf(id) !== index)
      .map((id) => issue('DUPLICATE_LEDGER_ROW', 'unique R01–R15', id, id)),
  ]
}

function verificationIssues(ledger, ref, readArtifact) {
  const expected = ledger?.verificationMdSha256
  if (!HASH.test(expected ?? '')) {
    return [issue('INVALID_VERIFICATION_MD_DIGEST', 'SHA-256 of s7/verification.md', expected)]
  }
  const path = posix.join(posix.dirname(ref.path), 'verification.md')
  if (!safePath(path) || path !== 's7/verification.md') {
    return [issue('INVALID_VERIFICATION_MD_PATH', 's7/verification.md', path)]
  }
  try {
    const actual = digest(readArtifact(path))
    return actual === expected ? []
      : [issue('VERIFICATION_MD_DIGEST_MISMATCH', expected, actual)]
  } catch (error) {
    return [issue('VERIFICATION_MD_BYTES_MISSING', path, error?.message ?? String(error))]
  }
}

function validateStage7Ledger({ ledger, ref, readArtifact } = {}) {
  if (ledger?.schemaVersion !== STAGE7_LEDGER_SCHEMA) {
    return { valid: false, issues: [issue('INVALID_LEDGER_SCHEMA', STAGE7_LEDGER_SCHEMA, ledger?.schemaVersion)] }
  }
  const rows = listed(ledger.rows)
  const issues = [...verificationIssues(ledger, ref, readArtifact), ...identityIssues(rows),
    ...rows.flatMap((row) => rowIssues(row, readArtifact))]
  return { valid: issues.length === 0, issues }
}

export function evaluateStage7LedgerEvidence({ stage, receipts, readArtifact } = {}) {
  if (String(stage?.id) !== '7') return { valid: true, issues: [] }
  const ref = ledgerRef(receipts)
  if (!ref) return { valid: false, issues: [issue('MISSING_STAGE7_LEDGER', 'E7.1 requirement-ledger artifact', null)] }
  const loaded = readJson(readArtifact, ref)
  if (loaded.issues) return { valid: false, issues: loaded.issues }
  return validateStage7Ledger({ ledger: loaded.value, ref, readArtifact })
}
