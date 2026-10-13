import { goalGaps } from './gaps.mjs'
import { declaredRatio } from './measures.mjs'
import { projectIdentities } from './identities.mjs'
import { protocolCoverage } from './coverage.mjs'

export function projectGoals(result) {
  const identities = projectIdentities(result.snapshot.goals)
  const goals = structuredClone(result.snapshot.goals).map(goal => {
    const gaps = goalGaps(result.snapshot, goal, result, identities)
    return { ...goal, gaps, metrics: goal.metrics.map(metric => ({ ...metric,
      supportStatus: result.review.state === 'accepted' && !gaps.length ? 'reviewed-source-declaration' : 'source-declared',
      ratio: declaredRatio(metric, result.review, gaps),
      claims: metric.claims.map(claim => ({ ...claim, supportedStatus: 'withheld', reasons: [...gaps,
        'Importer does not evaluate campaign truth, source authority, attainment or benefit'] })) })) }
  })
  return { goals, identities,
    protocolCoverage: protocolCoverage(goals),
    attainment: { state: 'not-evaluated', reason: 'Import and review retain source declarations; they do not establish attainment' } }
}
