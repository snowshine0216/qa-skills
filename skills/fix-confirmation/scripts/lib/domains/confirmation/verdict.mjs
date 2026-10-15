import { digestBytes, digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

import { checkFingerprint } from './compatibility.mjs'

export const meaningful = value => typeof value === 'string' && value.trim().length > 0
export const hasExactTargetIdentity = target => Boolean(target) &&
  ['artifact', 'environment', 'configuration'].every(field => meaningful(target[field]))
const matches = (actual, expected) => hasExactTargetIdentity(actual) && hasExactTargetIdentity(expected) && digestValue(actual) === digestValue(expected)

export function bindObservation(check, observation, context) {
  const references = (observation.evidence ?? []).map((evidence, index) => {
    const accessible = typeof evidence.content === 'string' && !evidence.inaccessible
    const integrity = accessible && evidence.sha256 === digestBytes(evidence.content)
    const matchingTarget = matches(evidence.target, context.target)
    return { ...evidence, evidenceId: 'evidence-' + digestValue([context.attemptId, check.id, index]),
      accessible, integrity, matchingTarget }
  })
  return { ...observation, compatibilityFingerprint: checkFingerprint(check, context), fingerprint: digestValue({ target: context.target, scope: context.scope, check, symptom: context.symptom }), checkId: check.id, attemptId: context.attemptId,
    resultId: 'result-' + digestValue([context.attemptId, check.id]), expected: check.oracle,
    purpose: check.purpose, required: check.required, applicable: check.applicable,
    evidence: references, matchingTarget: matches(observation.target, context.target) }
}

function proven(observation) {
  return observation.matchingTarget && observation.evidence.length > 0 && observation.evidence.every(
    item => item.accessible && item.integrity && item.matchingTarget && item.sanitized === true)
}

export function projectVerdict(state) {
  const required = state.checks.filter(check => check.required && check.applicable)
  const relevant = state.observations.filter(item => state.checks.some(check => check.id === item.checkId && check.applicable))
  if (relevant.some(item => item.status === 'fail' && proven(item))) return 'failed'
  if (state.materialConflicts?.length) return 'inconclusive'
  if (required.some(check => relevant.some(item => item.checkId === check.id && item.status === 'blocked' &&
    item.blocker?.known === true && item.blocker.reason && item.blocker.source))) return 'blocked'
  if (!meaningful(state.symptom) || !meaningful(state.expectedBehavior) || !hasExactTargetIdentity(state.target) || !meaningful(state.scope)) return 'inconclusive'
  if (!required.some(check => check.purpose === 'original-symptom')) return 'inconclusive'
  return required.every(check => relevant.some(item => item.checkId === check.id &&
    item.status === 'pass' && proven(item))) ? 'confirmed' : 'inconclusive'
}
