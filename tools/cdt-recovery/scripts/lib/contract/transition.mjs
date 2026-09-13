const blocked = (state, reason) => ({
  ...state, status: 'blocked', blockedReasons: [reason], nextStageAllowed: false,
})

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string' && value.trim().length > 0

const validHandoff = handoff => isObject(handoff)
  && ['path', 'commitSha', 'treeSha', 'mergeSha', 'contentSha256'].every(field => isText(handoff[field]))

const validEvent = event => {
  if (!isObject(event) || !isText(event.type)) return false
  if (event.type === 'identity-changed') {
    return Array.isArray(event.domains) && event.domains.length > 0 && event.domains.every(isText)
  }
  if (event.type === 'handoff-committed') return validHandoff(event.handoff)
  return true
}

const start = (state, event) => {
  if (!event.baselineApproved) return blocked(state, 'APPROVED_BASELINE_REQUIRED')
  if (String(state.stageId) === '0' && event.predecessor === null) {
    return { ...state, status: 'active', rootSessionId: event.rootSessionId, bootstrap: true, blockedReasons: [] }
  }
  const predecessor = event.predecessor
  if (predecessor?.status !== 'handoff-committed'
    || !isText(predecessor?.merge?.sha)
    || !validHandoff(predecessor?.handoff)
    || predecessor.handoff.mergeSha !== predecessor.merge.sha) {
    return blocked(state, 'PREDECESSOR_HANDOFF_REQUIRED')
  }
  const fresh = event.rootSessionId
    ? event.rootSessionId !== predecessor.closingRootSessionId
    : event.freshSessionAttested === true
  return fresh
    ? { ...state, status: 'active', rootSessionId: event.rootSessionId, bootstrap: false, blockedReasons: [] }
    : blocked(state, 'FRESH_ROOT_SESSION_REQUIRED')
}

const acceptReview = (state, event) => {
  const reviewed = new Set(event.reviewedVisualIds ?? [])
  const missing = (event.requiredVisualIds ?? []).filter(id => !reviewed.has(id))
  return missing.length > 0
    ? { ...state, blockedReasons: ['MANDATORY_VISUAL_REVIEW_MISSING'] }
    : { ...state, status: 'accepted', approval: { ...event.approval }, blockedReasons: [] }
}

const reduceKnownEvent = (state, event) => {
  if (event.type === 'start') return start(state, event)
  if (event.type === 'accept-review') return acceptReview(state, event)
  if (event.type === 'reject-review') return {
    ...state, status: 'active', approval: null,
    rejection: { evidenceId: event.evidenceId, reason: event.reason },
    nextAction: event.nextAction, nextStageAllowed: false,
  }
  if (event.type === 'merge-succeeded') return state.status === 'accepted'
    ? { ...state, status: 'merged', merge: { sha: event.mergeSha, prNumber: event.prNumber }, nextStageAllowed: false }
    : blocked(state, 'ACCEPTANCE_REQUIRED_BEFORE_MERGE')
  if (event.type === 'handoff-failed') return state.status === 'merged'
    ? { ...state, status: 'transition-repair', handoffFailure: event.reason, nextStageAllowed: false }
    : blocked(state, 'MERGE_REQUIRED_BEFORE_HANDOFF')
  return null
}

const retryClose = (state, event) => {
  if (state.status !== 'transition-repair' || state.merge?.sha !== event.mergeSha) {
    return blocked(state, 'MERGE_IDENTITY_MISMATCH')
  }
  return { ...state, action: 'write-handoff', mergeRequired: false, nextStageAllowed: false }
}

const receiptId = receipt => typeof receipt === 'string' ? receipt : receipt?.evidenceId
const v2IdentityChange = (state, event) => {
  const affected = event.affectedEvidenceIds
  if (!Array.isArray(affected) || affected.some(id => !isText(id)) || new Set(affected).size !== affected.length) {
    return blocked(state, 'MALFORMED_STAGE_EVENT')
  }
  const affectedSet = new Set(affected)
  const receipts = (state.receipts ?? []).filter(receipt => !affectedSet.has(receiptId(receipt)))
  const acceptedIds = state.approval?.evidenceIds
  const approvalAffected = !Array.isArray(acceptedIds) || acceptedIds.some(id => affectedSet.has(id))
  return { ...state, status: 'active', approval: approvalAffected ? null : state.approval,
    receipts, invalidated: [...event.domains], invalidatedEvidenceIds: [...affected], nextStageAllowed: false }
}

export const reduceStageEvent = (state, event) => {
  if (!validEvent(event)) return blocked(state, 'MALFORMED_STAGE_EVENT')
  const known = reduceKnownEvent(state, event)
  if (known) return known
  if (event.type === 'retry-close') return retryClose(state, event)
  if (event.type === 'identity-changed' && event.schema === 'cdt-evidence-lineage-transition/v2') {
    return v2IdentityChange(state, event)
  }
  if (event.type === 'identity-changed') return {
    ...state, status: 'active', approval: null, receipts: [],
    invalidated: [...event.domains], nextStageAllowed: false,
  }
  if (event.type === 'handoff-committed' && ['merged', 'transition-repair'].includes(state.status)) {
    if (state.merge?.sha !== event.handoff.mergeSha) return blocked(state, 'HANDOFF_MERGE_IDENTITY_MISMATCH')
    return {
      ...state, status: 'handoff-committed', humanStatus: 'closed', handoff: { ...event.handoff },
      closingRootSessionId: event.closingRootSessionId ?? state.rootSessionId,
      nextStageAllowed: false,
    }
  }
  return blocked(state, 'INVALID_STAGE_TRANSITION')
}
