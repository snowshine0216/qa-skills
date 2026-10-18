import { bindLifecycle, monthPeriod, monthTotalsFromEvents, weekPeriod } from './periods.mjs'
import { assertNotReplacedByTrackA, goalRows } from './goals.mjs'

// Agent-authored private digest composition (AC39–AC41). Semantic prose is
// supplied; code binds period, goals, coverage and next actions.
export function composeDigest(input) {
  assertNotReplacedByTrackA(input.imports)
  const period = bindLifecycle(input.period === 'month' ? monthPeriod(input.asOf) : weekPeriod(input.asOf), input.lifecycle)
  const goals = goalRows(input.imports ?? {})
  const facts = {
    trackA: input.facts?.trackA ?? { state: 'absent' },
    rtt: input.facts?.rtt ?? { state: 'absent' },
    rca: input.facts?.rca ?? { state: 'absent' },
  }
  const coverage = input.coverage ?? { gaps: [], review: 'pending' }
  const actions = input.actions ?? { rca: [], lesson: [], plan: [] }
  const addenda = (input.lateEvidence ?? []).map(item => ({ label: item.afterCutoff ? 'addendum' : 'restatement',
    at: item.at, retainsOriginalBytes: true, sourceRef: item.sourceRef }))
  const sharedIdentities = [...new Set((input.sharedWork ?? []).map(item => item.identity))]
  const monthEvents = input.period === 'month' ? monthTotalsFromEvents(input.monthEvents ?? [], period) : null
  return { period, goals, facts, coverage, actions, addenda, sharedIdentities, monthEvents,
    formalAi: { preserved: true, note: 'Three AI scenarios/types remain owning protocols, not replaced by Track A/RTT.' } }
}
