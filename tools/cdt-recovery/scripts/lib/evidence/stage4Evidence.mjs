import { PILOT_KEYS, NODE_IDS, orderAssetSet } from './stage3Evidence.mjs'
import { collectObservedAssetIssues } from './stage4ObservedIdentity.mjs'

export { PILOT_KEYS, NODE_IDS, orderAssetSet }
export const SOURCE_FAMILIES = Object.freeze([
  'portal-plan', 'confluence-page', 'xmind-attachment', 'planner-plan', 'execution-source',
])
const HASH = /^[a-f0-9]{64}$/
const fail = message => { throw new Error(`Incomplete Stage 4 evidence: ${message}`) }
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E4.1', expected, actual })
const listed = value => (Array.isArray(value) ? value : [])
const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value)
const evidenceOf = journey => journey?.journeyEvidence ?? journey?.observations?.[0] ?? journey ?? {}

export function mergeStage4Evidence(journeys = []) {
  const rows = journeys.map(evidenceOf).filter(isObject)
  const first = rows[0] ?? {}
  return {
    ...first,
    matrixPins: rows.reduce((acc, row) => ({ ...acc, ...(row.matrixPins ?? {}) }), {}),
    acquisitionEvidence: rows.reduce((acc, row) => ({ ...acc, ...(row.acquisitionEvidence ?? row.pilotAcquisition ?? {}) }), {}),
    familyReceipts: rows.reduce((acc, row) => ({ ...acc, ...(row.familyReceipts ?? {}) }), {}),
  }
}

function validateLayout(value, viewport) {
  if (value?.viewport?.width !== viewport.width || value?.viewport?.height !== viewport.height) fail('viewport identity does not match Playwright project')
  if (value.documentOverflow !== false || value.bodyOverflow !== false) fail('document overflow was observed')
}

function validateAssets(value) {
  const valid = row => typeof row?.path === 'string' && HASH.test(row.sha256 ?? '')
  if (value?.index?.path !== '/' || !valid(value.index)) fail('served index identity is missing')
  if (!value.scripts?.some(row => valid(row) && row.path.includes('investigation'))) fail('served investigation JavaScript identity is missing')
  if (!value.styles?.some(row => valid(row) && row.path.includes('investigation'))) fail('served investigation CSS identity is missing')
  if (!value.scripts?.some(row => valid(row) && row.path.includes('test-evidence'))
    && !value.styles?.some(row => valid(row) && row.path.includes('matrix'))) {
    fail('served matrix identity is missing')
  }
}

function validateHierarchy(value) {
  if (value?.queue !== true || JSON.stringify(value.nodeIds) !== JSON.stringify([...NODE_IDS])) fail('queue and six investigation nodes were not observed')
  if (value.topSummary !== false || value.healthStrip !== false || value.populationStat !== false) fail('top summary, health strip, or population stat was present')
}

export function validateStage4JourneyEvidence({ evidence, journeyId, viewport }) {
  if (evidence?.schema !== 'cdt-stage4-journey/v1') fail('unsupported journey schema')
  if (evidence.journeyId !== journeyId) fail(`journey ID ${evidence.journeyId} does not match ${journeyId}`)
  if (!Array.isArray(evidence.actions) || evidence.actions.length === 0
    || evidence.actions.some(row => !row?.action || row.result !== 'observed')) fail('journey actions and results were not recorded')
  validateLayout(evidence.layout, viewport)
  validateAssets(evidence.servedAssets)
  validateHierarchy(evidence.hierarchy)
  if (evidence.referenceComparison?.source !== 'frozen-reference' || !HASH.test(evidence.referenceComparison.sha256 ?? '')) {
    fail('frozen-C comparison was not bound to the frozen reference')
  }
  if (!isObject(evidence.casePins) || !PILOT_KEYS.every(key => HASH.test(evidence.casePins[key]?.caseRevision ?? '')
    && HASH.test(evidence.casePins[key]?.artifactDigest ?? ''))) fail('six case revision and artifact digest pins are missing')
  return evidence
}

function forgedMemberIssues(evidence) {
  const forged = listed(evidence.historicalDispositions)
    .filter(row => row.kind === 'applicable' && row.originalApplicability !== 'applicable')
  return forged.length ? [issue('FORGED_HISTORICAL_MEMBER', 'original applicable members only', forged)] : []
}

function pilotReceiptIssues(evidence) {
  const rows = evidence.acquisitionEvidence ?? {}
  const missing = PILOT_KEYS.filter(key => rows[key] == null)
  return missing.length ? [issue('MISSING_PILOT_RECEIPT', PILOT_KEYS, missing)] : []
}

function familiesOf(evidence, key) {
  return evidence.acquisitionEvidence?.[key]?.families ?? evidence.familyReceipts?.[key] ?? {}
}

function familyReceiptIssues(evidence) {
  const skipped = PILOT_KEYS.flatMap(key => SOURCE_FAMILIES
    .filter(family => familiesOf(evidence, key)[family]?.status === 'skipped')
    .map(family => ({ key, family })))
  if (skipped.length) return [issue('SKIPPED_REQUIRED_FAMILY', SOURCE_FAMILIES, skipped)]
  const missing = PILOT_KEYS.flatMap(key => SOURCE_FAMILIES
    .filter(family => familiesOf(evidence, key)[family] == null)
    .map(family => ({ key, family })))
  return missing.length ? [issue('MISSING_FAMILY_RECEIPT', SOURCE_FAMILIES, missing)] : []
}

function digestIssues(evidence, expectedIdentity) {
  const expected = expectedIdentity?.testEvidencePins ?? {}
  const observed = evidence.testEvidencePins ?? {}
  const mismatched = PILOT_KEYS.filter(key => ['lookupDigest', 'requirementDigest', 'attemptDigest', 'cellDigest']
    .some(field => expected[key]?.[field] && observed[key]?.[field] !== expected[key][field]))
  return mismatched.length ? [issue('DIGEST_MISMATCH', expected, mismatched)] : []
}

function collapseIssues(evidence, identity) {
  const digest = identity?.releaseBundlePins?.digest
  const collapsed = Boolean(digest) && PILOT_KEYS.some(key => identity?.casePins?.[key]?.caseRevision === digest)
  const context = evidence.queue?.context ?? {}
  if (collapsed || context.featureRelease != null || context.bundleVersion != null) {
    return [issue('CASE_BUNDLE_REVISION_COLLAPSE', 'distinct caseRevision and bundle pins; case featureRelease/bundleVersion null', { digest, context })]
  }
  return []
}

function matrixIssues(evidence) {
  const pins = evidence.matrixPins ?? {}
  if (pins['case-entry'] == null || pins['release-entry'] == null) {
    return [issue('MISSING_MATRIX_ENTRY', ['case-entry', 'release-entry'], Object.keys(pins))]
  }
  const left = pins['case-entry']; const right = pins['release-entry']
  if (left.evidenceScopeId === right.evidenceScopeId
    && JSON.stringify(left.cellIds) !== JSON.stringify(right.cellIds)) {
    return [issue('DIGEST_MISMATCH', left.cellIds, right.cellIds)]
  }
  if (left.evidenceScopeId !== right.evidenceScopeId
    && (!listed(left.memberIds).length || !listed(right.memberIds).length || left.visibleScope?.membersExposed !== true)) {
    return [issue('DIGEST_MISMATCH', 'differing scopes expose members', { left, right })]
  }
  return []
}

function negativeIssues(evidence, mode) {
  const negative = evidence.originalNegative
  if (negative?.synthetic === true && (negative.liveOriginal === true || mode === 'live' || evidence.liveAcceptanceClaim)) {
    return [issue('SYNTHETIC_NEGATIVE_AS_LIVE', 'original BCIN-9122/26.09 identity', negative)]
  }
  if ((mode === 'live' && evidence.liveAcceptanceClaim !== false && evidence.liveAcceptanceClaim != null)
    || evidence.liveAcceptanceClaim === true) {
    if (negative == null || negative.synthetic === true || negative.sourceId !== 'BCIN-9122' || negative.label !== '26.09'
      || negative.identity == null) {
      return [issue('ORIGINAL_NEGATIVE_EVIDENCE_MISSING', 'original later BCIN-9122 26.09 identity', negative ?? null)]
    }
  }
  return []
}

function zeroRunsIssues(evidence) {
  const certified = Object.values(evidence.acquisitionEvidence ?? {})
    .some(row => row?.certifiedNoTesting === true || row?.outcome === 'no-testing')
  const emptyLabel = listed(evidence.historicalDispositions)
    .some(row => /not tested/i.test(`${row.displayedText ?? ''}`) && !(row.receiptId && row.nextSource))
  const relabel = Object.values(evidence.acquisitionEvidence ?? {})
    .some(row => row?.certifiedCompleteSearch === true && row?.attemptsCount === 0)
  return certified || emptyLabel || relabel
    ? [issue('ZERO_RUNS_CERTIFIED', 'bounded receipt and next source; never not-tested from empty arrays', evidence.acquisitionEvidence)]
    : []
}

function isolatedLiveIssues({ mode, identity, evidence }) {
  if (mode === 'candidate-isolated' && (identity?.realInstanceAcceptance === true || evidence.realInstanceAcceptance === true)) {
    return [issue('ISOLATED_MARKED_LIVE', 'realInstanceAcceptance false for candidate-isolated', true)]
  }
  return []
}

export function collectStage4CaptureIssues({ journeys = [], expectedIdentity, mode, identity }) {
  const evidence = mergeStage4Evidence(journeys)
  return [
    ...forgedMemberIssues(evidence), ...pilotReceiptIssues(evidence), ...familyReceiptIssues(evidence),
    ...digestIssues(evidence, expectedIdentity), ...collapseIssues(evidence, identity ?? expectedIdentity),
    ...matrixIssues(evidence), ...negativeIssues(evidence, mode), ...zeroRunsIssues(evidence),
    ...isolatedLiveIssues({ mode, identity, evidence }), ...collectObservedAssetIssues(evidence.servedAssets),
  ]
}

export { collectObservedAssetIssues, observedStage4Identity, projectObservedAssetSet } from './stage4ObservedIdentity.mjs'
