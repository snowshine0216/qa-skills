import { escapeCell, sourceRows } from '../shared/detail.mjs'
import { declaredFact, scorecardDeclaration } from './declarations.mjs'

const unknown = reason => ({ state: 'unknown', reason })
const factText = fact => ['known', 'source-declared'].includes(fact?.state) ? `source-declared:${fact.value}` : fact?.state ?? 'unknown'
const targetBases = Object.freeze({ customer: '>=10% observational Fixed proxy reduction, comparability gated',
  feature: 'Accepted feature/release obligations and actual freeze/TCMS/readout decisions',
  ai: 'Mandatory quality/access gates; exploratory 20% effort reduction, no combined score',
  learning: '100% on time, zero overdue; >=1 evidenced applied/shared lesson',
  release: 'Owning initial/eventual/exposure/RCA/release obligations',
  collaboration: 'Agreed commitments and >=2 distinct real tasks for bounded repeated use' })
export function monthlyRows(goals, asOf, review) {
  return goals.map(goal => {
    const metric = goal.metrics[0]
    const declaration = scorecardDeclaration(goal, asOf, review)?.metadata.scorecard
    return { goalId: goal.id, name: goal.name, baseline: declaredFact(declaration?.baseline, 'Compatible baseline not independently established'),
      current: declaration ? declaredFact(declaration.current, 'No current value supplied') :
        review?.state === 'accepted' ? metric?.ratio ?? unknown('No reviewed measure supplied') : unknown('No reviewed measure at asOf'),
      targetBasis: { state: 'known', value: targetBases[goal.id], provenance: 'accepted canonical six-goal decision' },
      judgment: { state: 'withheld', reason: 'Rendering/import does not establish attainment' }, population: structuredClone(goal.population),
      numerator: structuredClone(metric?.numerator ?? unknown('No numerator supplied')),
      denominator: structuredClone(metric?.denominator ?? unknown('No denominator supplied')),
      sample: structuredClone(metric?.sample ?? unknown('No sample supplied')), sourceIds: [...goal.population.sourceIds],
      review: structuredClone(goal.population.review), asOf, gaps: [...goal.gaps, ...goal.limitations],
      metrics: structuredClone(goal.metrics), protocols: structuredClone(goal.protocols), records: structuredClone(goal.records) }
  })
}
export const rowText = row => '| ' + [row.name, factText(row.baseline), factText(row.current), factText(row.targetBasis),
  row.judgment.state, row.population.id, factText(row.numerator), factText(row.denominator), factText(row.sample),
  `${row.sourceIds.join(',')}/${row.review.state}/${row.asOf}/detail.md`, row.gaps.join('; ') || 'none declared'].map(escapeCell).join(' | ') + ' |'
export function monthlyFacts(projection) {
  return { rows: monthlyRows(projection.goals, projection.asOf, projection.inventoryReviewAtCutoff), sourceRows: sourceRows(projection) }
}
