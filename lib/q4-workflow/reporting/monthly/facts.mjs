import { escapeCell } from '../shared/detail.mjs'
import { declaredHistory } from './declarations.mjs'
import { canonicalJson } from '../../evidence/codec.mjs'

const row = cells => '| ' + cells.map(escapeCell).join(' | ') + ' |'
const text = value => canonicalJson(value)
export function monthlyBoundFacts(projection, period, preparedAt) {
  const history = declaredHistory(projection.goals, projection.asOf, projection.inventoryReviewAtCutoff)
  return [row(['Period', period.start, period.end, period.boundary, period.timezone, period.partial ? 'partial' : 'frozen']),
    row(['Cutoff', projection.asOf, 'Prepared', preparedAt, 'Inventory review at cutoff', projection.inventoryReviewAtCutoff.state]),
    ...history.trends.map(trend => row(['Trend', trend.month, trend.state, text(trend.declarations)])),
    row(['Milestones', history.milestones.state, text(history.milestones.declarations)]),
    ...projection.records.map(record => row(['Source result', record.id, record.resultRevisionId, record.digest,
      record.verdict ?? 'no terminal verdict', record.snapshot.lifecycle ?? 'unknown', text(record.snapshot.target ?? null),
      text(record.review), text(record.snapshot.attempts?.map(attempt => attempt.attemptId) ?? [])])),
    ...projection.goals.flatMap(goal => [row(['Owning measures', goal.id, text(goal.metrics)]),
      row(['Owning protocols', goal.id, text(goal.protocols), text(goal.records)])])]
}
