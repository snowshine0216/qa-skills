// Task 7 (coverage-contract v3): PURE campaign scheduling over the v3
// execution view + a derived unit-status map (plan-constraints "Execution
// contract, scheduling, and run accounting"). Master-first per campaign;
// P0/P1 campaigns before P2/P3 (P2/P3 starts only when every runnable P0/P1
// unit is terminal); mandatory canaries unlock ONLY on master pass; ordered
// journey legs run leg-by-leg via depends_on; failure propagation is typed
// (product assertion / fixture / reset / run-pausing auth-environment-build);
// batching is state-compatible only. The sibling v2 scheduler (scheduler.mjs)
// is untouched — v1/v2 runs never enter this module. No I/O, no mutation.

const isP01 = (priority) => priority === 'P0' || priority === 'P1'
const masterUnitId = (campaignId) => `${campaignId}:master`

// Statuses that no longer occupy a scheduling slot: the unit either finished
// or was explicitly taken out of play. `conditional` is NOT terminal — it is a
// dormant canary that may still activate — but it is not runnable either.
const TERMINAL = new Set(['pass', 'fail', 'blocked', 'unsupported', 'cancelled', 'deferred'])
const RUN_PAUSING_FAILURES = new Set(['auth', 'environment', 'build_health'])

function depsSatisfied(unit, statuses) {
  return (unit.depends_on_campaigns ?? []).every((dep) => statuses.get(masterUnitId(dep)) === 'pass')
}

// Pure: the units dispatchable RIGHT NOW. Only `pending` units with every
// campaign dependency's master passed are candidates (masters start pending,
// canaries start conditional — master-first by construction). P2/P3 units are
// withheld while ANY P0/P1 unit is still pending/running.
export function selectRunnableUnits(view, statuses, { paused = false } = {}) {
  if (paused) return []
  const units = view?.units ?? []
  const candidates = units.filter((u) => statuses.get(u.unit_id) === 'pending' && depsSatisfied(u, statuses))
  const p01Open = units.some((u) => isP01(u.priority) && ['pending', 'running'].includes(statuses.get(u.unit_id)))
  return candidates.filter((u) => isP01(u.priority) || !p01Open)
}

// Pure: the activation events a master's PASS unlocks — mandatory canaries
// always; budget canaries only when the caller confirms remaining budget.
// Diagnostic canaries never activate on success (they exist for failure
// diagnosis — see propagationEventsForFailure).
export function activationEventsAfterMasterPass(view, masterId, { withinBudget = false } = {}) {
  const campaignId = (view?.units ?? []).find((u) => u.unit_id === masterId)?.campaign_id
  if (!campaignId) return []
  return (view.units ?? [])
    .filter((u) => u.campaign_id === campaignId && u.role === 'canary' && u.unlock_when === 'master_pass')
    .filter((u) => u.canary_kind === 'mandatory' || (u.canary_kind === 'budget' && withinBudget))
    .map((u) => ({ unit_id: u.unit_id, status: 'pending', reason: 'unlocked-by-master-pass' }))
}

// Pure: transitive dependent campaigns of `campaignId` (journey legs and any
// fan-out consumers), via depends_on edges.
function dependentsOf(view, campaignId) {
  const out = new Set()
  const queue = [campaignId]
  while (queue.length > 0) {
    const id = queue.shift()
    for (const c of (view.campaigns ?? []).filter((x) => (x.depends_on ?? []).includes(id))) {
      if (!out.has(c.id)) { out.add(c.id); queue.push(c.id) }
    }
  }
  return out
}

const blockEvent = (unitId, reason) => ({ unit_id: unitId, status: 'blocked', reason })
const notTerminal = (statuses) => (u) => !TERMINAL.has(statuses.get(u.unit_id))

function fixtureFailureEvents(view, statuses, failed, fixtureBlockScope) {
  const sameFixture = (u) => u.unit_id !== failed.unit_id && u.fixture != null && u.fixture === failed.fixture
  const isGlobal = fixtureBlockScope === 'global'
  const matchesScope = (u) => isGlobal || u.surface === failed.surface
  return (view.units ?? [])
    .filter((u) => sameFixture(u) && matchesScope(u))
    .filter(notTerminal(statuses))
    .map((u) => blockEvent(u.unit_id, 'fixture'))
}

function resetFailureEvents(view, statuses, failed) {
  const campaign = (view.campaigns ?? []).find((c) => c.id === failed.campaign_id)
  const contaminated = new Set(campaign?.state_mutations ?? [])
  const shares = (c) => [...(c.required_initial_state ?? []), ...(c.state_mutations ?? [])]
    .some((s) => contaminated.has(s))
  return (view.units ?? [])
    .filter((u) => u.campaign_id !== failed.campaign_id)
    .filter((u) => { const c = (view.campaigns ?? []).find((x) => x.id === u.campaign_id); return c != null && shares(c) })
    .filter(notTerminal(statuses))
    .map((u) => blockEvent(u.unit_id, 'reset'))
}

function productFailureEvents(view, statuses, failed) {
  const dependents = dependentsOf(view, failed.campaign_id)
  return (view.units ?? []).flatMap((u) => {
    if (u.unit_id === failed.unit_id) return []
    if (dependents.has(u.campaign_id)) {
      return TERMINAL.has(statuses.get(u.unit_id)) ? [] : [blockEvent(u.unit_id, 'master-failed')]
    }
    if (u.campaign_id !== failed.campaign_id || u.role !== 'canary') return []
    if (u.canary_kind === 'diagnostic') return [{ unit_id: u.unit_id, status: 'pending', reason: 'diagnostic-activated' }]
    return TERMINAL.has(statuses.get(u.unit_id)) ? [] : [blockEvent(u.unit_id, 'master-failed')]
  })
}

// Pure: typed failure propagation. Product assertion failure stops that
// campaign's dependents and non-diagnostic canaries — declared diagnostics
// activate instead — and never touches independent P0/P1 work. Fixture failure
// blocks every non-terminal consumer of that fixture ON THE SAME SURFACE as the
// failed unit (read from the unit itself, never its campaign — a canary's
// surface may legitimately differ from its campaign master's). Passing
// `fixture_block_scope: 'global'` on the failure opts back into the old
// fixture-name-only fan-out across every surface; any other value (including
// absent) is surface-scoped. Reset failure blocks every campaign sharing the
// contaminated state. Auth / environment / build-health failures pause the
// WHOLE run (no per-unit events).
export function propagationEventsForFailure(view, statuses, { unit_id, failure_kind, fixture_block_scope }) {
  if (RUN_PAUSING_FAILURES.has(failure_kind)) return { pauseRun: true, events: [] }
  const failed = (view?.units ?? []).find((u) => u.unit_id === unit_id)
  if (!failed) return { pauseRun: false, events: [] }
  if (failure_kind === 'fixture') {
    return { pauseRun: false, events: fixtureFailureEvents(view, statuses, failed, fixture_block_scope) }
  }
  if (failure_kind === 'reset') return { pauseRun: false, events: resetFailureEvents(view, statuses, failed) }
  return { pauseRun: false, events: productFailureEvents(view, statuses, failed) }
}

// Pure: group campaigns into dispatch batches. Only state-COMPATIBLE campaigns
// share a batch: idempotent campaigns grouped by (fixture, required initial
// state); any state-mutating campaign runs isolated so its mutations can never
// contaminate a batchmate mid-flight.
export function batchStateCompatible(campaigns) {
  const grouped = new Map()
  const isolated = []
  for (const campaign of campaigns ?? []) {
    if (campaign.idempotent === false || (campaign.state_mutations ?? []).length > 0) {
      isolated.push([campaign])
      continue
    }
    const key = JSON.stringify([campaign.fixture ?? null, [...(campaign.required_initial_state ?? [])].sort()])
    grouped.set(key, [...(grouped.get(key) ?? []), campaign])
  }
  return [...grouped.values(), ...isolated]
}

// Pure: run completion. `conditional` (never-activated canaries), `deferred`
// (approved trim), `blocked`, and `unsupported` do NOT prevent completion;
// outstanding `pending`/`running` work and required `manual_required` gates do.
const COMPLETION_BLOCKERS = new Set(['pending', 'running', 'manual_required'])
export function isRunComplete(statuses) {
  return [...statuses.values()].every((s) => !COMPLETION_BLOCKERS.has(s))
}
