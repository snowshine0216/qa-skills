import { hasExactTargetIdentity } from '../confirmation/verdict.mjs'
import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

const meaningful = value => typeof value === 'string' && value.trim().length > 0
const sameTarget = (left, right) => hasExactTargetIdentity(left) && hasExactTargetIdentity(right) && digestValue(left) === digestValue(right)

export function materialQuestions(input, safety = {}) {
  const route = safety.route, action = safety.actionScope
  return [route?.surface !== 'Library' || route?.access !== 'verified' || !meaningful(route.source) ||
    route.principal !== input.actor || !sameTarget(route.target, input.target) ? 'Library route/access' : null,
    !hasExactTargetIdentity(input.target) ? 'Exact target' : null,
    !meaningful(input.symptom) ? 'Original symptom' : null, !meaningful(input.expectedBehavior) ? 'Expected behavior' : null,
    !meaningful(input.scope) || !input.checks.some(check => check.purpose === 'original-symptom' && check.required && check.applicable) ? 'Agreed checks' : null,
    input.checks.some(check => !meaningful(check.oracle) || !meaningful(check.applicabilitySource)) ? 'Check oracle/applicability' : null,
    action?.state !== 'known' || !meaningful(action.value) || !meaningful(action.source) ||
      !sameTarget(action.target, input.target) ? 'Authorized action scope' : null].filter(Boolean)
}
