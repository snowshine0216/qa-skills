import { VERIFICATION_KINDS } from './schema.mjs'

const [DETECTION_REPLAY, PROCESS_REHEARSAL, EVIDENCE_REPAIR] = VERIFICATION_KINDS
const FAIL_RESULTS = new Set(['fail', 'failed', 'detected'])
const PASS_RESULTS = new Set(['pass', 'passed'])
const LATER_APPROVED_STATES = new Set(['implemented', 'revised', 'blocked'])

const blocked = (kind, reason) => ({ status: 'blocked', kind, reason })
const inconclusive = (kind, reason) => ({ status: 'inconclusive', kind, reason })

const isApproved = (action) =>
  action?.state === 'approved'
  || (action?.approval != null && LATER_APPROVED_STATES.has(action.state))

const approvalGate = (action, kind) =>
  isApproved(action) ? null : blocked(kind, 'approval-required')

const omittedGate = (payload, implemented, kind, missingReason) => {
  if (payload != null) return null
  if (implemented === true) return blocked(kind, 'completion-is-not-verification')
  return blocked(kind, missingReason)
}

const sourceGate = (source, kind, missingReason) => {
  if (source === 'model-assertion') return blocked(kind, 'model-assertion-not-proof')
  if (source !== 'recorded-check') return blocked(kind, missingReason)
  return null
}

const hasReplaySide = (side) =>
  side?.artifactId != null
  && side?.digest != null
  && side?.checkId != null
  && side?.result != null

const replayIdentityGate = (replay, kind) => {
  if (!hasReplaySide(replay?.faulty) || !hasReplaySide(replay?.corrected)) {
    return blocked(kind, 'replay-prerequisites-missing')
  }
  if (replay.faulty.checkId !== replay.corrected.checkId) {
    return blocked(kind, 'replay-prerequisites-missing')
  }
  if (replay.faulty.digest === replay.corrected.digest) {
    return blocked(kind, 'replay-prerequisites-missing')
  }
  return null
}

const discriminatesReplay = (replay) =>
  FAIL_RESULTS.has(replay.faulty.result) && PASS_RESULTS.has(replay.corrected.result)

export function verifyDetection({ action, replay, implemented } = {}) {
  const kind = DETECTION_REPLAY
  const gated = approvalGate(action, kind)
    ?? omittedGate(replay, implemented, kind, 'replay-prerequisites-missing')
    ?? sourceGate(replay.source, kind, 'replay-prerequisites-missing')
    ?? replayIdentityGate(replay, kind)
  if (gated) return gated
  if (!discriminatesReplay(replay)) return inconclusive(kind, 'replay-did-not-discriminate')
  return {
    status: 'verified',
    kind,
    reason: null,
    preventsDefects: null,
    identities: {
      faulty: replay.faulty,
      corrected: replay.corrected,
      checkId: replay.faulty.checkId,
    },
  }
}

const processDemonstrated = (actionType, rehearsal) => {
  if (actionType === 'execution-selection') return rehearsal.previouslyMissedCheckSelected === true
  if (actionType === 'signal-handling') return rehearsal.adverseSignalReachedDecision === true
  return false
}

const processPrerequisiteGate = (action, rehearsal, kind) => {
  if (rehearsal.identities?.checkId == null) return blocked(kind, 'rehearsal-prerequisites-missing')
  if (rehearsal.kind !== action.actionType) return blocked(kind, 'rehearsal-prerequisites-missing')
  return null
}

export function verifyProcessControl({ action, rehearsal, implemented } = {}) {
  const kind = PROCESS_REHEARSAL
  const gated = approvalGate(action, kind)
    ?? omittedGate(rehearsal, implemented, kind, 'rehearsal-prerequisites-missing')
    ?? sourceGate(rehearsal.source, kind, 'rehearsal-prerequisites-missing')
    ?? processPrerequisiteGate(action, rehearsal, kind)
  if (gated) return gated
  if (!processDemonstrated(action.actionType, rehearsal)) {
    return inconclusive(kind, 'rehearsal-did-not-demonstrate')
  }
  return {
    status: 'verified',
    kind,
    reason: null,
    adoptionSeparate: true,
  }
}

const repairPrerequisiteGate = (restoration, kind) => {
  if (restoration.scope == null) return blocked(kind, 'repair-prerequisites-missing')
  if (restoration.identityRestored === true && restoration.completenessRestored === true) return null
  return inconclusive(kind, 'repair-incomplete')
}

export function verifyEvidenceRepair({ action, restoration, implemented } = {}) {
  const kind = EVIDENCE_REPAIR
  const gated = approvalGate(action, kind)
    ?? omittedGate(restoration, implemented, kind, 'repair-prerequisites-missing')
    ?? repairPrerequisiteGate(restoration, kind)
  if (gated) return gated
  return {
    status: 'verified',
    kind,
    reason: null,
    preventsDefects: false,
  }
}

export function verifyAction(input = {}) {
  const actionType = input.action?.actionType
  if (actionType === 'detection') return verifyDetection(input)
  if (actionType === 'execution-selection' || actionType === 'signal-handling') {
    return verifyProcessControl(input)
  }
  if (actionType === 'evidence-repair') return verifyEvidenceRepair(input)
  return { status: 'blocked', reason: 'unknown-action-type' }
}
