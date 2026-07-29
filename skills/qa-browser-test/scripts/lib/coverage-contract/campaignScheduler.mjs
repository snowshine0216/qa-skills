// Task 7 (coverage-contract v3): PURE campaign scheduling over the v3
// execution view + a derived unit-status map (plan-constraints "Execution
// contract, scheduling, and run accounting"). Master-first per campaign;
// P0/P1 campaigns before P2/P3 (P2/P3 starts only when every runnable P0/P1
// unit is terminal); mandatory canaries unlock ONLY on master pass; ordered
// journey legs run leg-by-leg via depends_on; failure propagation is typed
// (product assertion / fixture / reset / run-pausing auth-environment-build);
// batching is state-compatible only. The sibling v2 scheduler (scheduler.mjs)
// is untouched — v1/v2 runs never enter this module. No I/O, no mutation.

import { V3_SCHEDULING_TERMINAL as TERMINAL } from './checkJournal.mjs'

const isP01 = (priority) => priority === 'P0' || priority === 'P1'
const masterUnitId = (campaignId) => `${campaignId}:master`

const RUN_PAUSING_FAILURES = new Set(['auth', 'environment', 'build_health'])

function depsSatisfied(unit, statuses) {
  return (unit.depends_on_campaigns ?? []).every((dep) => statuses.get(masterUnitId(dep)) === 'pass')
}

// Pure: the units dispatchable RIGHT NOW. Only `pending` units with every
// campaign dependency's master passed are candidates (masters start pending,
// canaries start conditional — master-first by construction). P2/P3 units are
// withheld while any P0/P1 unit is still competing for a lane.
//
// "Competing" means RUNNING, or pending AND dispatchable — which is what this
// module's header has always claimed ("P2/P3 starts only when every runnable
// P0/P1 unit is terminal"). The code used to say `pending` alone, and the two
// are not the same thing (#472): a P0/P1 parked on a dependency that can no
// longer be satisfied is not queued behind a lane, it is stuck, and withholding
// every P2/P3 unit behind it buys nothing. BCIN-8194 measured ~2h13m of withheld
// P2 work; most of that window had a P0/P1 genuinely running, so this recovers
// the parked case rather than the whole figure.
export function selectRunnableUnits(view, statuses, { paused = false } = {}) {
  if (paused) return []
  const units = view?.units ?? []
  const candidates = units.filter((u) => statuses.get(u.unit_id) === 'pending' && depsSatisfied(u, statuses))
  const dispatchable = new Set(candidates.map((u) => u.unit_id))
  const p01Open = units.some((u) => isP01(u.priority) && (
    statuses.get(u.unit_id) === 'running' || dispatchable.has(u.unit_id)
  ))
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

// Each *Candidates fn returns the units a kind WOULD block ignoring their current status.
// Applying `notTerminal` is deferred to propagationEventsForFailure so the same list can be
// filtered twice — once for real, once counterfactually — which is what makes the ordering
// dependency in #471 measurable instead of invisible.
function fixtureFailureCandidates(view, failed, fixtureBlockScope) {
  const sameFixture = (u) => u.unit_id !== failed.unit_id && u.fixture != null && u.fixture === failed.fixture
  const isGlobal = fixtureBlockScope === 'global'
  const matchesScope = (u) => isGlobal || u.surface === failed.surface
  return (view.units ?? []).filter((u) => sameFixture(u) && matchesScope(u)).map((u) => [u, 'fixture'])
}

function resetFailureCandidates(view, failed) {
  const campaign = (view.campaigns ?? []).find((c) => c.id === failed.campaign_id)
  const contaminated = new Set(campaign?.state_mutations ?? [])
  const shares = (c) => [...(c.required_initial_state ?? []), ...(c.state_mutations ?? [])]
    .some((s) => contaminated.has(s))
  return (view.units ?? [])
    .filter((u) => u.campaign_id !== failed.campaign_id)
    .filter((u) => { const c = (view.campaigns ?? []).find((x) => x.id === u.campaign_id); return c != null && shares(c) })
    .map((u) => [u, 'reset'])
}

function productFailureCandidates(view, failed) {
  const dependents = dependentsOf(view, failed.campaign_id)
  return (view.units ?? []).flatMap((u) => {
    if (u.unit_id === failed.unit_id) return []
    if (dependents.has(u.campaign_id)) return [[u, 'master-failed']]
    if (u.campaign_id !== failed.campaign_id || u.role !== 'canary') return []
    if (u.canary_kind === 'diagnostic') return []
    return [[u, 'master-failed']]
  })
}

// Diagnostic canaries ACTIVATE on a product-assertion failure rather than block — they exist
// for exactly this moment. Never order-sensitive (activation does not consult TERMINAL), so
// they bypass the candidate/counterfactual split entirely.
function diagnosticActivations(view, failed, failureKind) {
  if (failureKind === 'fixture' || failureKind === 'reset' || failureKind === 'unavailable') return []
  return (view.units ?? [])
    .filter((u) => u.campaign_id === failed.campaign_id && u.role === 'canary' && u.canary_kind === 'diagnostic')
    .map((u) => ({ unit_id: u.unit_id, status: 'pending', reason: 'diagnostic-activated' }))
}

function candidatesForKind(view, failed, failureKind, fixtureBlockScope) {
  if (failureKind === 'unavailable') return []
  if (failureKind === 'fixture') return fixtureFailureCandidates(view, failed, fixtureBlockScope)
  if (failureKind === 'reset') return resetFailureCandidates(view, failed)
  return productFailureCandidates(view, failed)
}

// Pure: typed failure propagation — the POLICY half of the #469 split. What a kind says to
// block; NOT what is structurally determined by it (unitReachability.mjs owns that, and runs
// for every kind).
//
//   product_assertion  that campaign's dependents and non-diagnostic canaries; declared
//                      diagnostics activate instead. Independent P0/P1 work is never touched.
//   fixture            every non-terminal consumer of that fixture ON THE SAME SURFACE as the
//                      failed unit (read from the unit itself, never its campaign — a
//                      canary's surface may legitimately differ from its master's). Passing
//                      `fixture_block_scope: 'global'` opts back into the old
//                      fixture-name-only fan-out across every surface.
//   reset              every campaign sharing the contaminated state.
//   auth / environment / build_health   pause the WHOLE run (no per-unit events).
//   unavailable        NOTHING. The ONE unit/persona/build this unit needed does not exist
//                      here; no other unit learns anything from that. BCIN-8194 needed this
//                      three times and had to fake it with a hand-written reclassification
//                      note, because `environment` halts a healthy run and `fixture` blames
//                      whatever dashboard the unit happens to name (#469).
//
// Returns `orderSensitive`: the units this failure WOULD have blocked had it been ingested
// while they were still open. Non-empty means the run's outcome depended on dispatch order
// (#471) — in the pilot, five healthy Library units including a 24-check P1 survived only
// because the blocked result.json files were restored last, and nothing said so.
export function propagationEventsForFailure(view, statuses, { unit_id, failure_kind, fixture_block_scope }) {
  if (RUN_PAUSING_FAILURES.has(failure_kind)) return { pauseRun: true, events: [], orderSensitive: [] }
  const failed = (view?.units ?? []).find((u) => u.unit_id === unit_id)
  if (!failed) return { pauseRun: false, events: [], orderSensitive: [] }

  const candidates = candidatesForKind(view, failed, failure_kind, fixture_block_scope)
  const open = candidates.filter(([u]) => notTerminal(statuses)(u))
  return {
    pauseRun: false,
    events: [
      ...open.map(([u, reason]) => blockEvent(u.unit_id, reason)),
      ...diagnosticActivations(view, failed, failure_kind),
    ],
    orderSensitive: candidates
      .filter(([u]) => !notTerminal(statuses)(u))
      .map(([u]) => u.unit_id),
  }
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
