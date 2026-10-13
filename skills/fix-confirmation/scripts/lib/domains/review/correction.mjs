import { bindObservation, projectVerdict } from '../confirmation/verdict.mjs'
import { validateObservation } from '../confirmation/contract.mjs'
import { meaningful } from '../../../../../../lib/q4-workflow/review/contract.mjs'

function rebindCorrectionObservation(previous, observation) {
  if (observation.evidence !== undefined && (!Array.isArray(observation.evidence) ||
    observation.evidence.some(item => !item || typeof item !== 'object' || Array.isArray(item)))) throw new Error('INVALID_OBSERVATION')
  const identities = [observation.attemptId, observation.resultId, ...(observation.evidence ?? []).map(item => item.evidenceId)]
  if (identities.some(value => value !== undefined && !meaningful(value))) throw new Error('INVALID_OBSERVATION')
  const check = previous.checks.find(item => item.id === observation.checkId)
  if (!check) throw new Error('INVALID_OBSERVATION')
  const prior = previous.observations.find(item => item.checkId === observation.checkId)
  const attemptId = observation.attemptId ?? prior?.attemptId ?? previous.attemptId
  const bound = bindObservation(check, validateObservation(observation), { ...previous, attemptId })
  const resultId = observation.resultId ?? (attemptId === prior?.attemptId ? prior.resultId : bound.resultId)
  return { ...bound, resultId, evidence: bound.evidence.map((item, index) => ({ ...item,
    evidenceId: observation.evidence?.[index]?.evidenceId ??
      (attemptId === prior?.attemptId ? prior.evidence?.[index]?.evidenceId : undefined) ?? item.evidenceId })) }
}

export function normalizeFcCorrection(previous, candidate) {
  const allowed = ['observations', 'materialConflicts', 'limitations', 'residualRisk', 'nextOwner', 'neededDecision', 'dueTime', 'gaps', 'review']
  if (Object.keys(candidate).some(key => !allowed.includes(key) && JSON.stringify(candidate[key]) !== JSON.stringify(previous[key]))) {
    throw new Error('INVALID_CORRECTION')
  }
  if (!Array.isArray(candidate.observations) || candidate.observations.some(item => !item || typeof item !== 'object' || Array.isArray(item)) ||
    new Set(candidate.observations.map(item => item.checkId)).size !== candidate.observations.length) {
    throw new Error('INVALID_OBSERVATION')
  }
  const observations = candidate.observations.map(observation => rebindCorrectionObservation(previous, observation))
  const state = { ...candidate, observations }
  return { ...state, verdict: state.lifecycle === 'completed' ? projectVerdict(state) : null }
}

export function hasConfirmedProof(snapshot) {
  return snapshot.lifecycle === 'completed' && normalizeFcCorrection(snapshot, snapshot).verdict === 'confirmed'
}
