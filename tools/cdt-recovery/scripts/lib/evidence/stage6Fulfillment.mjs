import { createHash } from 'node:crypto'
import { posix } from 'node:path'

export const STAGE6_FULFILLMENT_SCHEMA = 'cdt-stage6-fulfillment/v1'
const CASES = Object.freeze(['BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942'])
const ATTEMPTS = Object.freeze(['hypothesis eligibility', 'case proof search', 'action evidence'])
const RELEASES = Object.freeze(['25.12', '25.11', '25.08'])
const DISPOSITIONS = new Set(['captured-complete', 'captured-partial', 'unavailable-after-search', 'not-attempted', 'blocked', 'deferred'])
const NODES = Object.freeze(['customer', 'change', 'artifact', 'tests', 'investigation', 'action'])
const LAYOUT = Object.freeze(['queue', 'pinned-case', 'supporting-evidence', 'proposed-action'])
const HASH = /^[a-f0-9]{64}$/
const COLLECTION = Object.freeze({
  'source-observation': 'sourceObservations',
  association: 'associations',
  'case-mechanism': 'caseMechanisms',
})
const listed = (value) => Array.isArray(value) ? value : []
const issue = (code, expected, actual) => ({
  code, requirementId: 'R15', evidenceId: 'E6.1', expected, actual,
})
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')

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

function claimsOf(value, kind) {
  return listed(value?.[COLLECTION[kind]])
}

function claimKeys(value) {
  return Object.keys(COLLECTION).flatMap((kind) => (
    claimsOf(value, kind).map((claim) => `${kind}|${claim.findingId}`)
  ))
}

function claimIssues(rows, readArtifact) {
  const groups = new Map()
  for (const row of rows) {
    const key = `${row.release}|${row.envelope?.path}|${row.apiPin?.path}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return [...groups.values()].flatMap((group) => {
    const envelope = readJson(readArtifact, group[0].envelope)
    const api = readJson(readArtifact, group[0].apiPin)
    const ui = readJson(readArtifact, group[0].uiCaptureRef)
    if (envelope.issues || api.issues || ui.issues) {
      return [...(envelope.issues ?? []), ...(api.issues ?? []), ...(ui.issues ?? [])]
    }
    const expectedKeys = group.map((row) => `${row.claimKind}|${row.findingId}`)
    const envelopeKeys = claimKeys(envelope.value)
    const apiKeys = claimKeys(api.value)
    return [
      ...envelopeKeys.filter((key) => !expectedKeys.includes(key))
        .map((key) => issue('EXTRA_ENVELOPE_CLAIM_ROW', expectedKeys, key)),
      ...apiKeys.filter((key) => !expectedKeys.includes(key))
        .map((key) => issue('EXTRA_API_CLAIM_ROW', expectedKeys, key)),
      ...group.flatMap((row) => {
        const expected = { release: row.release, claimKind: row.claimKind, findingId: row.findingId }
        const inEnvelope = claimsOf(envelope.value, row.claimKind).some((claim) => claim.findingId === row.findingId)
        const inApi = claimsOf(api.value, row.claimKind).some((claim) => claim.findingId === row.findingId)
        return [
          ...(inEnvelope ? [] : [issue('MISSING_ENVELOPE_CLAIM_ROW', expected, row.envelope)]),
          ...(inApi ? [] : [issue('MISSING_API_CLAIM_ROW', expected, row.apiPin)]),
        ]
      }),
    ]
  })
}

function acceptedLimitation(fulfillment, row) {
  const accepted = ['accepted', 'accepted-with-evidence-limit']
  return listed(fulfillment.limitations).some((limit) => accepted.includes(limit.status ?? limit.acceptance)
    && (row.release ? limit.release === row.release && (limit.userRef || limit.userMessageRef)
      : limit.caseKey === row.caseKey && limit.attemptKind === row.attemptKind
        && [limit.userRef, limit.userMessageRef].includes(row.acceptedLimitationRef)))
}

function mandatoryIssues(fulfillment) {
  const rows = listed(fulfillment.mandatoryAttempts)
  const keys = rows.map((row) => `${row.caseKey}|${row.attemptKind}`)
  const expected = CASES.flatMap((caseKey) => ATTEMPTS.map((kind) => `${caseKey}|${kind}`))
  return [
    ...expected.filter((key) => !keys.includes(key)).map((key) => issue('MISSING_MANDATORY_ATTEMPT', key, null)),
    ...rows.flatMap((row) => {
      if (row.disposition === 'not-attempted') return [issue('MANDATORY_NOT_ATTEMPTED', 'attempted disposition', row)]
      if (row.disposition === 'unavailable-after-search' && !acceptedLimitation(fulfillment, row)) {
        return [issue('UNACCEPTED_UNAVAILABLE_LIMIT', 'accepted typed limitation', row)]
      }
      if (row.disposition === 'deferred' && row.reason !== 'customer-first-discovery-share') {
        return [issue('INVALID_DEFERRED_ATTEMPT', 'customer-first-discovery-share', row.reason)]
      }
      if (!DISPOSITIONS.has(row.disposition)) {
        return [issue('INVALID_ATTEMPT_DISPOSITION', [...DISPOSITIONS], row.disposition)]
      }
      return []
    }),
  ]
}

function journeyIssues(fulfillment) {
  const rows = listed(fulfillment.journeys)
  const required = [
    ['live', 'S6-FINDINGS-ACTIONS-LIVE@recovery-desktop'],
    ['live', 'S6-FINDINGS-ACTIONS-LIVE@recovery-mobile'],
    ['candidate-isolated', 'S6-FINDINGS-ACTIONS-LIVE@recovery-desktop'],
    ['candidate-isolated', 'S6-SYNTHETIC-LIFECYCLE@recovery-desktop'],
    ['candidate-isolated', 'S6-FINDINGS-ACTIONS-LIVE@recovery-mobile'],
    ['candidate-isolated', 'S6-SYNTHETIC-LIFECYCLE@recovery-mobile'],
  ]
  const keys = rows.map((row) => `${row.mode}|${row.journeyId}`)
  return [
    ...required.filter(([mode, id]) => !keys.includes(`${mode}|${id}`))
      .map(([mode, id]) => issue('MISSING_STAGE6_JOURNEY', { mode, journeyId: id }, null)),
    ...rows.flatMap((row) => {
      const isSyntheticId = row.journeyId?.startsWith('S6-SYNTHETIC-LIFECYCLE@')
      if (isSyntheticId && (row.synthetic !== true || row.mode === 'live' || row.realInstanceAcceptance === true)) {
        return [issue('SYNTHETIC_JOURNEY_CLAIMED_LIVE', 'candidate-isolated synthetic:true', row)]
      }
      if (row.mode === 'candidate-isolated' && row.realInstanceAcceptance === true) {
        return [issue('FIXTURE_AS_LIVE', false, row.realInstanceAcceptance)]
      }
      return listed(row.artifactDigests).every((value) => HASH.test(value))
        ? [] : [issue('INVALID_CAPTURE_ARTIFACT', 'SHA-256 artifact digests', row.artifactDigests)]
    }),
  ]
}

function lineageIssues(fulfillment) {
  return listed(fulfillment.proofLineage).flatMap((row) => {
    if (!['proven', 'reused'].includes(row.proofStatus)) return []
    return [
      ...(!HASH.test(row.cdaReceiptDigest ?? '')
        ? [issue('PROVEN_WITHOUT_CDA_RECEIPT', 'CDA receipt SHA-256', row)] : []),
      ...(typeof row.proofRulesVersion !== 'string' || row.proofRulesVersion === ''
        ? [issue('MISSING_PROOF_RULES_VERSION', 'named proof rules version', row)] : []),
      ...(listed(row.applicabilityEvidence).length === 0
        ? [issue('MISSING_APPLICABILITY_EVIDENCE', 'applicability evidence receipt', row)] : []),
    ]
  })
}

function structureIssues(fulfillment) {
  const actual = fulfillment.cStructure ?? {}
  return JSON.stringify(actual.nodeIds) === JSON.stringify(NODES)
    && JSON.stringify(actual.layout) === JSON.stringify(LAYOUT)
    ? [] : [issue('C_STRUCTURE_MISMATCH', { nodeIds: NODES, layout: LAYOUT }, actual)]
}

export function validateStage6Fulfillment({ fulfillment, readArtifact } = {}) {
  if (fulfillment?.schemaVersion !== STAGE6_FULFILLMENT_SCHEMA) {
    return { valid: false, issues: [issue('INVALID_FULFILLMENT_SCHEMA', STAGE6_FULFILLMENT_SCHEMA, fulfillment?.schemaVersion)] }
  }
  const claimRows = listed(fulfillment.claimRows)
  const claimKeys = claimRows.map((row) => `${row.release}|${row.claimKind}|${row.findingId}`)
  const issues = [
    ...RELEASES.filter((release) => !claimRows.some((row) => row.release === release)
      && !acceptedLimitation(fulfillment, { release }))
      .map((release) => issue('MISSING_RELEASE_CLAIM_ROWS', RELEASES, release)),
    ...claimKeys.filter((key, index) => claimKeys.indexOf(key) !== index)
      .map((key) => issue('DUPLICATE_CLAIM_ROW', 'unique release/claim/finding', key)),
    ...claimIssues(claimRows, readArtifact),
    ...mandatoryIssues(fulfillment),
    ...journeyIssues(fulfillment),
    ...lineageIssues(fulfillment),
    ...structureIssues(fulfillment),
  ]
  return { valid: issues.length === 0, issues }
}

function fulfillmentRef(receipts) {
  return listed(receipts?.visualArtifacts).find((row) => row?.evidenceId === 'E6.1')
    ?.artifacts?.find((row) => row?.kind === 'fulfillment') ?? null
}

export function evaluateStage6FulfillmentEvidence({ stage, receipts, readArtifact } = {}) {
  if (String(stage?.id) !== '6') return { valid: true, issues: [] }
  const ref = fulfillmentRef(receipts)
  if (!ref) return { valid: false, issues: [issue('MISSING_STAGE6_FULFILLMENT', 'E6.1 fulfillment artifact', null)] }
  const loaded = readJson(readArtifact, ref)
  if (loaded.issues) return { valid: false, issues: loaded.issues }
  return validateStage6Fulfillment({ fulfillment: loaded.value, readArtifact })
}
