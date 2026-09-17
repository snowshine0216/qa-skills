import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'

const RELEASES = ['25.12', '25.11', '25.08']
const CASES = ['BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942']
const ATTEMPTS = ['hypothesis eligibility', 'case proof search', 'action evidence']
const NODE_IDS = ['customer', 'change', 'artifact', 'tests', 'investigation', 'action']
const LAYOUT = ['queue', 'pinned-case', 'supporting-evidence', 'proposed-action']

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function addJson(artifacts, path, value) {
  const bytes = Buffer.from(`${JSON.stringify(value)}\n`)
  artifacts.set(path, bytes)
  return { path, sha256: sha256(bytes) }
}

function claimData(release) {
  return {
    sourceObservations: [{ findingId: `observation:${release}` }],
    associations: [{ findingId: `association:${release}` }],
    caseMechanisms: [{ findingId: `introduction:${release}`, proofStatus: release === '25.12' ? 'proven' : 'absent' }],
  }
}

function claimRowsFor(artifacts, release) {
  const envelope = addJson(artifacts, `s6/${release}/findings.json`, claimData(release))
  const apiPin = addJson(artifacts, `s6/${release}/investigation-api.json`, claimData(release))
  const uiCaptureRef = addJson(artifacts, `s6/${release}/findings-ui.json`, { rendered: true })
  return [
    ['source-observation', `observation:${release}`],
    ['association', `association:${release}`],
    ['case-mechanism', `introduction:${release}`],
  ].map(([claimKind, findingId]) => ({
    release,
    claimKind,
    findingId,
    envelope,
    apiPin: { ...apiPin, release, bundleVersion: `bundle-${release}`, snapshotId: 'snapshot-s6' },
    uiCaptureRef,
  }))
}

function journeys() {
  const row = (journeyId, project, mode, synthetic, realInstanceAcceptance) => ({
    journeyId: `${journeyId}@${project}`,
    mode,
    synthetic,
    realInstanceAcceptance,
    artifactDigests: ['a'.repeat(64)],
  })
  return [
    row('S6-FINDINGS-ACTIONS-LIVE', 'recovery-desktop', 'live', false, true),
    row('S6-FINDINGS-ACTIONS-LIVE', 'recovery-mobile', 'live', false, true),
    row('S6-FINDINGS-ACTIONS-LIVE', 'recovery-desktop', 'candidate-isolated', false, false),
    row('S6-SYNTHETIC-LIFECYCLE', 'recovery-desktop', 'candidate-isolated', true, false),
    row('S6-FINDINGS-ACTIONS-LIVE', 'recovery-mobile', 'candidate-isolated', false, false),
    row('S6-SYNTHETIC-LIFECYCLE', 'recovery-mobile', 'candidate-isolated', true, false),
  ]
}

function mandatoryAttempts() {
  return CASES.flatMap((caseKey) => ATTEMPTS.map((attemptKind) => ({
    caseKey,
    attemptKind,
    disposition: caseKey === 'BCFR-4871' && attemptKind === 'case proof search'
      ? 'unavailable-after-search'
      : (caseKey === 'BCED-4942' && attemptKind === 'action evidence' ? 'deferred' : 'captured-partial'),
    receiptIds: [`receipt:${caseKey}:${attemptKind}`],
    searchedScope: ['retained-stage3-stage4-stage5'],
    acceptedLimitationRef: caseKey === 'BCFR-4871' && attemptKind === 'case proof search'
      ? 'user-message:accepted-proof-limit'
      : null,
    reason: caseKey === 'BCED-4942' && attemptKind === 'action evidence'
      ? 'customer-first-discovery-share'
      : null,
  })))
}

function fixture() {
  const artifacts = new Map()
  const fulfillment = {
    schemaVersion: 'cdt-stage6-fulfillment/v1',
    claimRows: RELEASES.flatMap((release) => claimRowsFor(artifacts, release)),
    mandatoryAttempts: mandatoryAttempts(),
    journeys: journeys(),
    proofLineage: [{
      findingId: 'introduction:25.12',
      proofStatus: 'proven',
      cdaReceiptDigest: 'b'.repeat(64),
      proofRulesVersion: 'cda-proof/v1',
      applicabilityEvidence: ['receipt:applicability'],
    }],
    cStructure: { nodeIds: NODE_IDS, layout: LAYOUT },
    limitations: [{
      caseKey: 'BCFR-4871',
      attemptKind: 'case proof search',
      status: 'accepted-with-evidence-limit',
      userRef: 'user-message:accepted-proof-limit',
    }],
  }
  return { artifacts, fulfillment }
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

function checkFulfillment(validateStage6Fulfillment, fulfillment, artifacts) {
  return validateStage6Fulfillment({ fulfillment, readArtifact: readFrom(artifacts) })
}

function withoutReleaseClaims(fulfillment, releases) {
  return {
    ...fulfillment,
    claimRows: fulfillment.claimRows.filter((row) => !releases.includes(row.release)),
  }
}

function notCollectedLimit(release, extras = {}) {
  return {
    release,
    status: 'accepted',
    reason: 'live-snapshot-findings-not-collected',
    userRef: 'user-message:2026-09-16-confirm-and-stage-done',
    ...extras,
  }
}

function withLimits(fulfillment, extraLimits) {
  return { ...fulfillment, limitations: [...fulfillment.limitations, ...extraLimits] }
}

test('Stage6 fulfillment rejects unattempted proof search unlabelled synthetic lifecycle and claim rows missing from the served API', async () => {
  const { evaluateStage6FulfillmentEvidence, validateStage6Fulfillment } = await import(
    '../../scripts/lib/evidence/stage6Fulfillment.mjs'
  )
  const complete = fixture()
  const check = (fulfillment, artifacts = complete.artifacts) => (
    checkFulfillment(validateStage6Fulfillment, fulfillment, artifacts)
  )
  expect(check(complete.fulfillment)).toEqual({ valid: true, issues: [] })
  const unattempted = structuredClone(complete.fulfillment)
  unattempted.mandatoryAttempts[0].disposition = 'not-attempted'
  expect(codes(check(unattempted))).toContain('MANDATORY_NOT_ATTEMPTED')
  const unlabelled = structuredClone(complete.fulfillment)
  Object.assign(unlabelled.journeys.find((row) => row.synthetic), {
    synthetic: false, mode: 'live', realInstanceAcceptance: true,
  })
  expect(codes(check(unlabelled))).toContain('SYNTHETIC_JOURNEY_CLAIMED_LIVE')
  const missingApi = structuredClone(complete.fulfillment)
  const apiPath = missingApi.claimRows[2].apiPin.path
  const apiBytes = Buffer.from(`${JSON.stringify({ ...claimData('25.12'), caseMechanisms: [] })}\n`)
  missingApi.claimRows.filter((row) => row.release === '25.12')
    .forEach((row) => { row.apiPin = { ...row.apiPin, sha256: sha256(apiBytes) } })
  expect(codes(check(missingApi, new Map(complete.artifacts).set(apiPath, apiBytes))))
    .toContain('MISSING_API_CLAIM_ROW')
  const inventedProof = structuredClone(complete.fulfillment)
  inventedProof.proofLineage[0].cdaReceiptDigest = null
  expect(codes(check(inventedProof))).toContain('PROVEN_WITHOUT_CDA_RECEIPT')
  const unavailable = structuredClone(complete.fulfillment)
  unavailable.limitations = []
  expect(codes(check(unavailable))).toContain('UNACCEPTED_UNAVAILABLE_LIMIT')
  expect(codes(check(withoutReleaseClaims(complete.fulfillment, ['25.11', '25.08']))))
    .toContain('MISSING_RELEASE_CLAIM_ROWS')
  expect(evaluateStage6FulfillmentEvidence({
    stage: { id: '5' }, receipts: {}, readArtifact: () => Buffer.from(''),
  })).toEqual({ valid: true, issues: [] })
})

test('Stage6 fulfillment accepts not-collected release claim gaps with a user limitation ref', async () => {
  const { validateStage6Fulfillment } = await import(
    '../../scripts/lib/evidence/stage6Fulfillment.mjs'
  )
  const complete = fixture()
  const check = (fulfillment) => checkFulfillment(
    validateStage6Fulfillment, fulfillment, complete.artifacts,
  )
  const missing = withoutReleaseClaims(complete.fulfillment, ['25.11', '25.08'])
  expect(codes(check(missing))).toContain('MISSING_RELEASE_CLAIM_ROWS')
  const rows2512 = complete.fulfillment.claimRows.filter((row) => row.release === '25.12')
  const accepted = withLimits(missing, [
    notCollectedLimit('25.11'),
    notCollectedLimit('25.08'),
  ])
  expect(accepted.claimRows).toEqual(rows2512)
  expect(check(accepted)).toEqual({ valid: true, issues: [] })
  const unaccepted = withLimits(missing, [notCollectedLimit('25.11')])
  expect(codes(check(unaccepted))).toContain('MISSING_RELEASE_CLAIM_ROWS')
  const rejected = withLimits(missing, [
    notCollectedLimit('25.11', { status: 'proposed' }),
    notCollectedLimit('25.08', { userRef: null, userMessageRef: null }),
  ])
  expect(codes(check(rejected))).toContain('MISSING_RELEASE_CLAIM_ROWS')
})

export { fixture as completeStage6Fixture, readFrom as readStage6Artifacts }
