import { existsSync, readFileSync } from 'node:fs'
import { validateCasePacket } from '../../../../../skills/customer-defect-trends/scripts/lib/investigation/casePacket.mjs'

export const PILOT_KEYS = Object.freeze([
  'BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942',
])
export const NODE_IDS = Object.freeze([
  'customer', 'change', 'artifact', 'tests', 'investigation', 'action',
])
export const PR_9507 = 'https://github.com/mstr-kiai/web-dossier/pull/20507'
const HASH = /^[a-f0-9]{64}$/
const fail = message => { throw new Error(`Incomplete Stage 3 evidence: ${message}`) }
const issue = (code, expected, actual) => ({ code, requirementId: 'R15', evidenceId: 'E3.1', expected, actual })
const listed = value => (Array.isArray(value) ? value : [])
const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value)
const byAssetPath = (left, right) => String(left?.path ?? '').localeCompare(String(right?.path ?? ''))

export function orderAssetSet(value) {
  if (!isObject(value)) return value
  return {
    ...value,
    scripts: listed(value.scripts).map(row => ({ ...row })).sort(byAssetPath),
    styles: listed(value.styles).map(row => ({ ...row })).sort(byAssetPath),
  }
}

function validateIdentity(evidence, expectedId) {
  if (evidence?.schema !== 'cdt-stage3-journey/v1') fail('unsupported journey schema')
  if (evidence.journeyId !== expectedId) fail(`journey ID ${evidence.journeyId} does not match ${expectedId}`)
  if (!Array.isArray(evidence.actions) || evidence.actions.length === 0
    || evidence.actions.some(row => !row?.action || row.result !== 'observed')) {
    fail('journey actions and results were not recorded')
  }
}

function validateLayout(value, viewport) {
  if (value?.viewport?.width !== viewport.width || value?.viewport?.height !== viewport.height) {
    fail('viewport identity does not match Playwright project')
  }
  if (value.documentOverflow !== false) fail('document overflow was observed')
  if (value.bodyOverflow !== false) fail('body overflow was observed')
}

function validateAssets(value) {
  const valid = row => typeof row?.path === 'string' && HASH.test(row.sha256 ?? '')
  if (value?.index?.path !== '/' || !valid(value.index)) fail('served index identity is missing')
  if (!value.scripts?.some(row => valid(row) && row.path.includes('investigation'))) {
    fail('served investigation JavaScript identity is missing')
  }
  if (!value.styles?.some(row => valid(row) && row.path.includes('investigation'))) {
    fail('served investigation CSS identity is missing')
  }
}

function validateHierarchy(value) {
  if (value?.queue !== true || value.supportingEvidence !== true || value.proposedAction !== true) {
    fail('queue, supporting evidence, and proposed action were not observed')
  }
  if (JSON.stringify(value.nodeIds) !== JSON.stringify([...NODE_IDS])) fail('six investigation nodes were not observed')
  if (value.topSummary !== false || value.healthStrip !== false || value.populationStat !== false) {
    fail('top summary, health strip, or population stat was present')
  }
}

function validateParity(evidence) {
  if (evidence.primaryDeepLinked !== false) fail('primary journey deep-linked Investigation')
  validateHierarchy(evidence.hierarchy)
  if (evidence.referenceComparison?.source !== 'frozen-reference' || !HASH.test(evidence.referenceComparison.sha256 ?? '')) {
    fail('frozen-C comparison was not bound to the frozen reference')
  }
}

function validatePilotLinks(evidence) {
  const rows = listed(evidence.pilotLinks)
  if (!PILOT_KEYS.every(key => rows.some(row => row.caseKey === key))) fail('six pilot link observations are missing')
  const pr = rows.find(row => row.caseKey === 'BCDA-9507')
  if (listed(pr?.evidenceUrls).includes(PR_9507) !== Boolean(pr?.evidenceUrls?.length)) {
    fail('BCDA-9507 PR link observation is inconsistent')
  }
  const later = rows.find(row => row.caseKey === 'BCED-4942')
  if (later?.sourceRelease !== '26.02') fail('BCED-4942 did not retain later label 26.02')
  const unknown = rows.find(row => row.caseKey === 'BCFR-4871')
  if (unknown?.reviewedUnknown !== true) fail('BCFR-4871 is not reviewed unknown')
  const left = rows.find(row => row.caseKey === 'BCIN-6936')?.complaintSummary
  const right = rows.find(row => row.caseKey === 'BCIN-6968')?.complaintSummary
  if (!left || !right || left === right) fail('shared-source complaints were not kept separate')
  if (rows.some(row => /untested|exhausted/i.test(`${row.artifactReason ?? ''}\n${row.testsReason ?? ''}`))) {
    fail('unknown artifact or tests used invented exhaustion language')
  }
}

function validatePins(evidence) {
  const pins = evidence.casePins
  if (!isObject(pins) || !PILOT_KEYS.every(key => HASH.test(pins[key]?.caseRevision ?? '') && HASH.test(pins[key]?.artifactDigest ?? ''))) {
    fail('six case revision and artifact digest pins are missing')
  }
}

export function validatePacketPin({ packet, pin }) {
  if (packet?.schemaVersion !== 'customer-defect-trends-case/v1' || pin == null) return
  const valid = validateCasePacket(packet)
  if (valid.context.caseRevision !== pin.caseRevision) {
    fail('packet semantic revision does not match the case pin')
  }
}

export function validateAttachedPackets(packets, pins) {
  if (!isObject(packets) || !isObject(pins)) return
  if (packets.schemaVersion) validatePacketPin({ packet: packets, pin: pins[packets.caseKey] })
  for (const key of PILOT_KEYS) {
    if (packets[key]?.schemaVersion) validatePacketPin({ packet: packets[key], pin: pins[key] })
  }
}

export function validateStage3JourneyEvidence({ evidence, journeyId, viewport }) {
  validateIdentity(evidence, journeyId)
  validateLayout(evidence.layout, viewport)
  validateAssets(evidence.servedAssets)
  validatePins(evidence)
  if (journeyId.startsWith('S3-INVESTIGATION-PARITY')) validateParity(evidence)
  else validatePilotLinks(evidence)
  return evidence
}

function pointerPath(path) {
  return /(?:^|\/)CURRENT\.json$/.test(path ?? '')
}

function observedLedgers(journeys) {
  return journeys.reduce((acc, journey) => ({
    ...acc, ...(journey.pilotAcquisition ?? journey.journeyEvidence?.pilotAcquisition ?? {}),
  }), {})
}

function indexIssues(expectedIdentity) {
  return PILOT_KEYS.flatMap(key => {
    const row = expectedIdentity?.evidenceIndex?.cases?.[key]
    const path = row?.locators?.[0]?.path
    if (!row || !path || pointerPath(path) || !existsSync(path)) {
      return [issue('MISSING_ACQUISITION_LEDGER', key, path ?? null)]
    }
    try {
      const ledger = JSON.parse(readFileSync(path, 'utf8'))
      const numeric = Number.isFinite(ledger?.cost?.requestCount) && Number.isFinite(ledger?.cost?.elapsedMs)
        && Number.isFinite(ledger?.budget?.requestCeiling)
      return numeric ? [] : [issue('MISSING_ACQUISITION_LEDGER', 'numeric budget/cost', ledger)]
    } catch { return [issue('MISSING_ACQUISITION_LEDGER', key, path)] }
  })
}

export function validatePilotAcquisitionEvidence({ journeys = [], expectedIdentity }) {
  const observed = observedLedgers(journeys)
  const missing = PILOT_KEYS.filter(key => observed[key] == null).map(key =>
    issue('MISSING_ACQUISITION_LEDGER', key, Object.keys(observed)))
  return [...indexIssues(expectedIdentity), ...missing]
}

export function observedStage3Identity(journeys, staticSha) {
  const row = journeys.find(item => item.manager) ?? journeys[0] ?? {}
  const assets = row.servedAssets ?? row.journeyEvidence?.servedAssets
  return {
    candidateRevision: row.identity?.candidateRevision,
    staticSha: staticSha ?? row.identity?.staticSha,
    snapshotId: row.manager?.snapshotId, bundleVersion: row.manager?.bundleVersion ?? '',
    reviewRevision: row.manager?.reviewRevision,
    originContext: row.queue?.context ?? row.origins?.context,
    queueContext: row.queue?.context, assetSet: orderAssetSet(assets), casePins: row.casePins ?? row.journeyEvidence?.casePins,
  }
}
