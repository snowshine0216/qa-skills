import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'

const REQUIREMENT_IDS = Array.from({ length: 15 }, (_, index) => `R${String(index + 1).padStart(2, '0')}`)
const LEDGER_PATH = 's7/requirement-ledger.json'
const VERIFICATION_PATH = 's7/verification.md'
const ATTEMPT_PATH = 's7/live-capture/attempt-receipt.json'
const USER_REF = 'user-message:2026-09-16-continue-handoff-and-implement-stage7'

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function jsonBytes(value) {
  return Buffer.from(`${JSON.stringify(value)}\n`)
}

function readFrom(artifacts) {
  return (path) => {
    const bytes = artifacts.get(path)
    if (!bytes) throw new Error(`missing artifact ${path}`)
    return bytes
  }
}

function codes(result) {
  return result.issues.map((row) => row.code)
}

function attemptBytes() {
  return jsonBytes({ attempt: 'live-snapshot', result: 'not-collected' })
}

function limitRow(digest) {
  return {
    requirementId: 'R14',
    disposition: 'accepted-with-evidence-limit',
    userDecisionRef: USER_REF,
    sourceLimitation: {
      receiptPath: ATTEMPT_PATH,
      sha256: digest,
      code: 'live-snapshot-not-collected',
    },
  }
}

function completeLedger() {
  const attempt = attemptBytes()
  const verification = Buffer.from('# Stage 7 verification\n')
  return {
    artifacts: new Map([[ATTEMPT_PATH, attempt], [VERIFICATION_PATH, verification]]),
    ledger: {
      schemaVersion: 'cdt-stage7-requirement-ledger/v1',
      verificationMdSha256: sha256(verification),
      rows: REQUIREMENT_IDS.map((requirementId) => (
        requirementId === 'R14' ? limitRow(sha256(attempt)) : { requirementId, disposition: 'accepted' }
      )),
    },
  }
}

function replaceRow(ledger, requirementId, row) {
  return {
    ...ledger,
    rows: ledger.rows.map((current) => current.requirementId === requirementId ? row : current),
  }
}

function evaluateLedger(evaluateStage7LedgerEvidence, ledger, artifacts, stageId = '7') {
  const bytes = jsonBytes(ledger)
  const packed = new Map(artifacts).set(LEDGER_PATH, bytes)
  return evaluateStage7LedgerEvidence({
    stage: { id: stageId },
    receipts: {
      visualArtifacts: [{
        evidenceId: 'E7.1',
        artifacts: [{ kind: 'requirement-ledger', path: LEDGER_PATH, sha256: sha256(bytes) }],
      }],
    },
    readArtifact: readFrom(packed),
  })
}

test('Stage7 ledger rejects open missing and unaccepted-limit rows', async () => {
  const { evaluateStage7LedgerEvidence } = await import('../../scripts/lib/evidence/stage7Ledger.mjs')
  const complete = completeLedger()
  const check = (ledger) => evaluateLedger(evaluateStage7LedgerEvidence, ledger, complete.artifacts)
  expect(check(complete.ledger)).toEqual({ valid: true, issues: [] })
  expect(evaluateStage7LedgerEvidence({
    stage: { id: '6' }, receipts: {}, readArtifact: () => Buffer.from(''),
  })).toEqual({ valid: true, issues: [] })
  expect(codes(evaluateStage7LedgerEvidence({
    stage: { id: '7' },
    receipts: { visualArtifacts: [{ evidenceId: 'E7.1', artifacts: [] }] },
    readArtifact: () => Buffer.from(''),
  }))).toContain('MISSING_STAGE7_LEDGER')
  expect(codes(check({ ...complete.ledger, schemaVersion: 'cdt-stage7-requirement-ledger/v0' })))
    .toContain('INVALID_LEDGER_SCHEMA')
  expect(codes(check({ ...complete.ledger, verificationMdSha256: 'not-a-digest' })))
    .toContain('INVALID_VERIFICATION_MD_DIGEST')
  const missing = {
    ...complete.ledger,
    rows: complete.ledger.rows.filter((row) => row.requirementId !== 'R12'),
  }
  expect(codes(check(missing))).toContain('MISSING_LEDGER_ROW')
  expect(codes(check(replaceRow(complete.ledger, 'R14', {
    requirementId: 'R14', disposition: 'open',
  })))).toContain('OPEN_LEDGER_ROW')
  expect(codes(check(replaceRow(complete.ledger, 'R14', {
    requirementId: 'R14', disposition: 'accepted-with-evidence-limit',
  })))).toContain('UNACCEPTED_EVIDENCE_LIMIT')
  expect(codes(check(replaceRow(complete.ledger, 'R10', {
    requirementId: 'R10',
    disposition: 'accepted',
    acquisition: { status: 'not-collected' },
  })))).toContain('NOT_COLLECTED_AS_ACCEPTED')
})

test('Stage7 ledger accepts fifteen rows with accepted-with-evidence-limit only when userDecisionRef and sourceLimitation cite a receipt', async () => {
  const { evaluateStage7LedgerEvidence } = await import('../../scripts/lib/evidence/stage7Ledger.mjs')
  const complete = completeLedger()
  const check = (ledger) => evaluateLedger(evaluateStage7LedgerEvidence, ledger, complete.artifacts)
  expect(complete.ledger.rows).toHaveLength(15)
  expect(complete.ledger.rows.map((row) => row.requirementId)).toEqual(REQUIREMENT_IDS)
  expect(check(complete.ledger)).toEqual({ valid: true, issues: [] })
  const omitted = replaceRow(complete.ledger, 'R14', {
    requirementId: 'R14',
    disposition: 'accepted-with-evidence-limit',
  })
  expect(check(omitted)).toMatchObject({ valid: false })
  expect(codes(check(omitted))).toContain('UNACCEPTED_EVIDENCE_LIMIT')
  const withoutHash = replaceRow(complete.ledger, 'R14', {
    requirementId: 'R14',
    disposition: 'accepted-with-evidence-limit',
    userDecisionRef: USER_REF,
    sourceLimitation: { receiptPath: ATTEMPT_PATH, code: 'live-snapshot-not-collected' },
  })
  expect(codes(check(withoutHash))).toContain('UNACCEPTED_EVIDENCE_LIMIT')
})

test('Stage7 ledger binds the adjacent verification.md bytes and rejects missing mismatched or unsafe evidence', async () => {
  const { evaluateStage7LedgerEvidence } = await import('../../scripts/lib/evidence/stage7Ledger.mjs')
  const complete = completeLedger()
  expect(evaluateLedger(evaluateStage7LedgerEvidence, complete.ledger, complete.artifacts)).toEqual({ valid: true, issues: [] })
  const missing = new Map(complete.artifacts); missing.delete(VERIFICATION_PATH)
  expect(codes(evaluateLedger(evaluateStage7LedgerEvidence, complete.ledger, missing))).toContain('VERIFICATION_MD_BYTES_MISSING')
  const changed = new Map(complete.artifacts).set(VERIFICATION_PATH, Buffer.from('# changed\n'))
  expect(codes(evaluateLedger(evaluateStage7LedgerEvidence, complete.ledger, changed))).toContain('VERIFICATION_MD_DIGEST_MISMATCH')
  const bytes = jsonBytes(complete.ledger)
  expect(codes(evaluateStage7LedgerEvidence({ stage: { id: '7' }, receipts: { visualArtifacts: [{ evidenceId: 'E7.1',
    artifacts: [{ kind: 'requirement-ledger', path: '../requirement-ledger.json', sha256: sha256(bytes) }] }] },
  readArtifact: readFrom(new Map([['../requirement-ledger.json', bytes]])) }))).toContain('UNSAFE_ARTIFACT_PATH')
})
