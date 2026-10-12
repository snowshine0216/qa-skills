import { projectVerdict, meaningful, hasExactTargetIdentity } from './verdict.mjs'

function checkGaps(check, observation) {
  if (!observation) return ['Check ' + check.id + ': missing observation']
  const prefix = 'Check ' + check.id + ': '
  return [observation.status !== 'pass' ? prefix + observation.status : null,
    observation.blocker?.reason ? prefix + observation.blocker.reason : null,
    !observation.matchingTarget ? prefix + 'target mismatch' : null,
    !observation.evidence.length ? prefix + 'missing evidence' : null,
    observation.evidence.some(item => !item.accessible) ? prefix + 'inaccessible evidence' : null,
    observation.evidence.some(item => item.accessible && !item.integrity) ? prefix + 'evidence SHA-256 mismatch' : null,
    observation.evidence.some(item => !item.matchingTarget) ? prefix + 'evidence target mismatch' : null].filter(Boolean)
}

export function closeoutState(state, endedAt) {
  const required = state.checks.filter(check => check.required && check.applicable)
  const gaps = [...state.gaps, ...state.materialConflicts,
    !meaningful(state.symptom) ? 'Original symptom not supplied' : null,
    !hasExactTargetIdentity(state.target) ? 'Exact target identity incomplete' : null,
    !meaningful(state.expectedBehavior) ? 'Expected behavior not supplied' : null,
    !meaningful(state.scope) ? 'Agreed scope not supplied' : null,
    !required.some(check => check.purpose === 'original-symptom') ? 'Required original-symptom check missing' : null,
    ...required.flatMap(check => checkGaps(check, state.observations.find(item => item.checkId === check.id)))].filter(Boolean)
  return { ...state, lifecycle: 'completed', verdict: projectVerdict(state), endedAt,
    gaps: [...new Set(gaps)], limitations: [...new Set([...(state.limitations ?? []),
      ...state.observations.flatMap(item => item.limitations ?? [])])] }
}
