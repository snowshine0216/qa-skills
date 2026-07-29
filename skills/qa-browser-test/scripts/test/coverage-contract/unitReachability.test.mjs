// Tests for the kind-INDEPENDENT half of the #469 split: reachability closure.
//
// Propagation (campaignScheduler.propagationEventsForFailure) is POLICY — the blast radius
// a failure_kind declares. Closure is STRUCTURE — a unit whose campaign-dependency chain can
// no longer reach `pass` has a determined outcome, not a pending one, whatever kind caused it.
//
// Before this module only `product_assertion` closed dependents (productFailureCandidates). A
// `fixture`- or `reset`-failed master left its dependents `pending` forever: depsSatisfied
// requires the master to be `pass`, so they were never runnable, and `pending` IS a completion
// blocker (statusAggregate.mjs's V3_COMPLETION_BLOCKERS). That is the latent deadlock behind
// #472's "has non-terminal units but none are runnable".
import { describe, it, expect } from 'vitest'
import { unreachableUnitEvents } from '../../lib/coverage-contract/unitReachability.mjs'

const unit = (id, campaignId, deps = [], extra = {}) => ({
  unit_id: id, campaign_id: campaignId, depends_on_campaigns: deps, role: 'master', ...extra,
})

// A → B → C journey chain, plus an independent D that depends on nothing.
const CHAIN_UNITS = [
  unit('A:master', 'A'),
  unit('B:master', 'B', ['A']),
  unit('C:master', 'C', ['B']),
  unit('D:master', 'D'),
]
const view = (units) => ({ units: [...units], campaigns: [] })
const statuses = (overrides = {}) =>
  new Map(CHAIN_UNITS.map((u) => [u.unit_id, overrides[u.unit_id] ?? 'pending']))

const idsOf = (events) => new Set(events.map((e) => e.unit_id))

describe('unreachableUnitEvents', () => {
  it('closes nothing while every dependency is still open', () => {
    expect(unreachableUnitEvents(view(CHAIN_UNITS), statuses())).toEqual([])
  })

  it('closes nothing when the dependency passed', () => {
    expect(unreachableUnitEvents(view(CHAIN_UNITS), statuses({ 'A:master': 'pass' }))).toEqual([])
  })

  // The case that deadlocked on main: a fixture-failed master's dependents were never closed.
  it('closes the whole transitive chain when a master is terminal-and-not-pass', () => {
    const events = unreachableUnitEvents(view(CHAIN_UNITS), statuses({ 'A:master': 'blocked' }))
    expect(idsOf(events)).toEqual(new Set(['B:master', 'C:master']))
    for (const e of events) {
      expect(e).toMatchObject({ status: 'blocked', reason: 'dependency-unreachable' })
    }
  })

  it('closes the chain for an `unsupported` master too — any terminal non-pass, not just fail', () => {
    const events = unreachableUnitEvents(view(CHAIN_UNITS), statuses({ 'A:master': 'unsupported' }))
    expect(idsOf(events)).toEqual(new Set(['B:master', 'C:master']))
  })

  it('never touches an independent campaign', () => {
    const events = unreachableUnitEvents(view(CHAIN_UNITS), statuses({ 'A:master': 'fail' }))
    expect(idsOf(events)).not.toContain('D:master')
  })

  it('never re-closes a unit that is already terminal', () => {
    const events = unreachableUnitEvents(
      view(CHAIN_UNITS),
      statuses({ 'A:master': 'fail', 'B:master': 'blocked' }),
    )
    expect(idsOf(events)).toEqual(new Set(['C:master']))
  })

  // A dormant canary is NOT unreachable-by-dependency — it is waiting on its own master's
  // pass, which activationEventsAfterMasterPass owns, and `conditional` never blocks
  // completion. Closing it here would turn "correctly never ran" into "blocked" (#470).
  it('leaves a dormant conditional canary alone', () => {
    const units = [...CHAIN_UNITS, unit('A:canary', 'A', [], { role: 'canary', canary_kind: 'mandatory' })]
    const map = new Map(units.map((u) => [u.unit_id, u.unit_id === 'A:canary' ? 'conditional' : 'pending']))
    map.set('A:master', 'fail')
    expect(idsOf(unreachableUnitEvents(view(units), map))).not.toContain('A:canary')
  })

  it('is idempotent — running it on its own output produces nothing further', () => {
    const first = unreachableUnitEvents(view(CHAIN_UNITS), statuses({ 'A:master': 'fail' }))
    const after = statuses({ 'A:master': 'fail' })
    for (const e of first) after.set(e.unit_id, e.status)
    expect(unreachableUnitEvents(view(CHAIN_UNITS), after)).toEqual([])
  })

  it('terminates on a dependency cycle instead of looping forever', () => {
    const cyclic = [unit('X:master', 'X', ['Y']), unit('Y:master', 'Y', ['X'])]
    const map = new Map(cyclic.map((u) => [u.unit_id, 'pending']))
    // Neither can ever pass, but neither is terminal — nothing is closed, and the fixed-point
    // walk must still return. A cycle is a real deadlock; classifyIdleDispatch reports it.
    expect(unreachableUnitEvents(view(cyclic), map)).toEqual([])
  })
})
