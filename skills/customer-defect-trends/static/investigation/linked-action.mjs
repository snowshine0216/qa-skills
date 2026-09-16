const asList = (value) => (Array.isArray(value) ? value : [])

function findingIdsForCase(caseKey, caseMechanisms) {
  return new Set(
    asList(caseMechanisms)
      .filter((row) => row?.caseKey === caseKey)
      .map((row) => row?.findingId)
      .filter((findingId) => typeof findingId === 'string'),
  )
}

function actionMatches(action, caseKey, findingIds) {
  const caseKeys = asList(action?.links?.caseKeys)
  const linkedFindingIds = asList(action?.links?.findingIds)
  return caseKeys.includes(caseKey)
    || linkedFindingIds.some((findingId) => findingIds.has(findingId))
}

function matchingRecord(rows, actionId) {
  return asList(rows).find((row) => row?.actionId === actionId) ?? null
}

function approvalRef(action) {
  return action?.approval?.digest
    ?? action?.approval?.eventId
    ?? action?.approval?.event_id
    ?? null
}

function trialStatus(action, prevention) {
  if (action?.trialStatus != null) return action.trialStatus
  const trial = prevention?.trials ?? prevention?.trial
  const activeId = trial?.activeId ?? trial?.active?.actionId ?? null
  return activeId === action?.actionId ? 'active' : 'backlog'
}

function effectivenessLabel(action, prevention) {
  const recommendation = matchingRecord(prevention?.recommendations, action?.actionId)
  const dossier = matchingRecord(prevention?.dossiers, action?.actionId)
  return action?.effectiveness?.label
    ?? action?.effectiveness
    ?? recommendation?.effectiveness?.label
    ?? dossier?.effectiveness?.label
    ?? 'not-evaluable'
}

function verificationStatus(action, prevention) {
  const dossier = matchingRecord(prevention?.dossiers, action?.actionId)
  return action?.verification?.status
    ?? dossier?.verification?.status
    ?? 'unverified'
}

function viewOf(action, prevention) {
  return {
    actionId: action.actionId,
    state: action.state,
    verificationStatus: verificationStatus(action, prevention),
    trialStatus: trialStatus(action, prevention),
    effectiveness: effectivenessLabel(action, prevention),
    proposalVersion: action.version ?? action.proposalVersion ?? null,
    approvalRef: approvalRef(action),
  }
}

export function linkedActionFor({ caseKey, caseMechanisms, prevention } = {}) {
  if (caseKey == null) return null
  const findingIds = findingIdsForCase(caseKey, caseMechanisms)
  const matches = asList(prevention?.actions)
    .filter((action) => actionMatches(action, caseKey, findingIds))
  if (matches.length === 0) return null
  if (matches.length > 1) {
    return {
      ambiguous: true,
      actionIds: matches.map((action) => action.actionId),
    }
  }
  return viewOf(matches[0], prevention)
}
