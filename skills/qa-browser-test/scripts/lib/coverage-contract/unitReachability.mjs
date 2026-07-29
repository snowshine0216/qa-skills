// skills/qa-browser-test/scripts/lib/coverage-contract/unitReachability.mjs
// The kind-INDEPENDENT half of the #469 taxonomy split.
//
// `failure_kind` used to answer two questions with one value: why did this unit fail, and
// what else must stop. Splitting them gives two mechanisms, not one:
//
//   PROPAGATION (campaignScheduler.propagationEventsForFailure) is POLICY — the blast radius
//   a kind declares. `fixture` fans out by fixture name on a surface; `reset` by contaminated
//   state; the auth/environment/build_health trio pauses the run; `unavailable` fans out to
//   nothing at all.
//
//   CLOSURE (this module) is STRUCTURE — independent of which kind fired. A unit whose
//   campaign-dependency chain can no longer reach `pass` has a DETERMINED outcome, not a
//   pending one. Recording that is not propagation; it is bookkeeping the scheduler already
//   owed.
//
// Why it has to exist before `unavailable` can: campaignScheduler's depsSatisfied requires a
// dependency's MASTER to be `pass`. Only the product-assertion path (productFailureCandidates)
// ever closed dependents, so a
// `fixture`- or `reset`-failed master already left its dependents `pending` forever — never
// runnable, and `pending` IS a completion blocker (statusAggregate.mjs's
// V3_COMPLETION_BLOCKERS). That is the latent deadlock behind #472's "has non-terminal units
// but none are runnable". A kind that propagates NOTHING would hit the same wall, so
// "propagates nothing" is only safe once closure is unconditional.
//
// Pure: no I/O, no mutation. The caller applies the returned events to the journal.

import { V3_SCHEDULING_TERMINAL as TERMINAL } from './checkJournal.mjs'

const masterUnitId = (campaignId) => `${campaignId}:master`

// Pure: a dependency is DEFINITIVELY unsatisfiable once its master is terminal and did not
// pass. Still-open (pending/running) or dormant (conditional) says nothing yet — the run may
// still get there, and guessing early would close work that could have run.
const deadDependency = (status) => status != null && TERMINAL.has(status) && status !== 'pass'

// Pure: a dormant canary is not unreachable-by-dependency. It waits on its own master's pass,
// which activationEventsAfterMasterPass owns, and `conditional` never blocks completion.
// Closing it here would turn "correctly never ran" into "blocked" — exactly the misreport
// #470 is about.
const isOpen = (status) => status === 'pending' || status === 'running'

/**
 * Pure: the block events that close every unit whose campaign dependencies can no longer
 * reach `pass`. Transitive — a closed unit's own dependents close in turn — computed as a
 * fixed point over a WORKING COPY of `statuses`, so the caller's map is never mutated.
 *
 * The loop is bounded by the number of open units (each pass closes at least one, or stops),
 * so a dependency CYCLE terminates rather than spinning: nothing in a cycle is terminal, so
 * nothing closes, and the walk returns empty. A cycle is a genuine deadlock and belongs to
 * classifyIdleDispatch, not here.
 */
export function unreachableUnitEvents(view, statuses) {
  const units = view?.units ?? []
  const working = new Map(statuses)
  const closed = []

  for (;;) {
    const next = units.filter((unit) => (
      isOpen(working.get(unit.unit_id))
      && (unit.depends_on_campaigns ?? []).some((dep) => deadDependency(working.get(masterUnitId(dep))))
    ))
    if (next.length === 0) return closed

    for (const unit of next) {
      working.set(unit.unit_id, 'blocked')
      closed.push({ unit_id: unit.unit_id, status: 'blocked', reason: 'dependency-unreachable' })
    }
  }
}
