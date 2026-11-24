// delivery.loop-backs (SPEC-feature-delivery §5): moves from Ready For Validation or Validation In
// Progress back to In Progress or To Do. One feature per unit: a hit when it looped back at least once.
// count = every loop-back of the release, k = features that looped back, n = features with readable
// transitions; unreadable transitions are left out. Pure.
import { catalogEntry } from '../catalog.mjs'
import { OUTSIDE, splitLeftOut } from '../unitReasons.mjs'
import { countResult, releaseScope } from './deliveryResult.mjs'
import { loopBacks, unreadableReason } from './spans.mjs'

const ID = 'delivery.loop-backs'

const moveText = (t) => `${t.from} → ${t.to} ${String(t.at).slice(0, 10)}`
const movesReason = (moves) => (moves.length
  ? { code: 'looped', text: `${moves.length} ${moves.length === 1 ? 'move' : 'moves'} back: ${moves.map(moveText).join(', ')}` }
  : { code: 'none', text: 'no move back from validation' })

const unit = (row) => {
  if (!Array.isArray(row.facts.transitions)) return { row, hit: OUTSIDE, corrected: false, reason: unreadableReason(row.facts) }
  const moves = loopBacks(row.facts.transitions)
  return { row, hit: moves.length > 0, corrected: false, moves: moves.length, reason: movesReason(moves), detail: { loopBacks: moves.length } }
}

const loopBackMetric = (rows, ctx) => {
  const scope = releaseScope(rows, ctx)
  return countResult(catalogEntry(ID), splitLeftOut(scope.rows.map(unit)), ctx, scope)
}

export const LOOP_BACK_METRICS = Object.freeze({ [ID]: loopBackMetric })
