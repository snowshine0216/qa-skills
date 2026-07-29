// #469 — the POLICY half of the cause/propagation split, plus #471's order-sensitivity
// diff and #472's P0/P1 gate. The structural half lives in unitReachability.test.mjs.
//
// BCIN-8194 needed a "this ONE unit/persona/build is unavailable" code three times (a missing
// USR_NoEmailPriv persona, a missing second server build, no mobile client on the host) and
// had none. `environment` halts a run that is not broken; `fixture` blames whatever dashboard
// the unit happens to name and blocks that dashboard's healthy siblings. The operator shipped
// a hand-written RECLASSIFICATION_NOTE.md instead.
import { describe, it, expect } from 'vitest'
import {
  propagationEventsForFailure,
  selectRunnableUnits,
} from '../../lib/coverage-contract/campaignScheduler.mjs'

const FIXTURE = 'DSH_SnapshotCapable'
const unit = (id, campaignId, extra = {}) => ({
  unit_id: id, campaign_id: campaignId, surface: 'Library-Subscription',
  fixture: FIXTURE, priority: 'P1', role: 'master', depends_on_campaigns: [], ...extra,
})

// Three units on one surface sharing one fixture NAME, plus a dependent of the first.
const UNITS = [
  unit('A:master', 'A'),
  unit('B:master', 'B'),
  unit('C:master', 'C'),
  unit('D:master', 'D', { depends_on_campaigns: ['A'] }),
]
const view = { units: UNITS, campaigns: [{ id: 'D', depends_on: ['A'] }, { id: 'A' }, { id: 'B' }, { id: 'C' }] }
const statuses = (overrides = {}) =>
  new Map(UNITS.map((u) => [u.unit_id, overrides[u.unit_id] ?? 'pending']))
const idsOf = (events) => new Set(events.map((e) => e.unit_id))

describe('failure_kind `unavailable` — terminal, zero lateral blast radius', () => {
  it('never pauses the run — unlike environment, which halts an environment that is not broken', () => {
    const { pauseRun } = propagationEventsForFailure(view, statuses(), {
      unit_id: 'A:master', failure_kind: 'unavailable',
    })
    expect(pauseRun).toBe(false)
    // Contrast, pinned so the distinction cannot silently collapse:
    expect(propagationEventsForFailure(view, statuses(), {
      unit_id: 'A:master', failure_kind: 'environment',
    }).pauseRun).toBe(true)
  })

  it('blocks NO sibling sharing the fixture name — unlike fixture, which blocks both', () => {
    const { events } = propagationEventsForFailure(view, statuses(), {
      unit_id: 'A:master', failure_kind: 'unavailable',
    })
    expect(events).toEqual([])
    // Contrast: the same failure typed `fixture` takes the healthy siblings down with it.
    const asFixture = propagationEventsForFailure(view, statuses(), {
      unit_id: 'A:master', failure_kind: 'fixture',
    })
    expect(idsOf(asFixture.events)).toEqual(new Set(['B:master', 'C:master', 'D:master']))
  })

  it('does not fall through to product_assertion — a dependent is not blocked BY the kind', () => {
    // D depends on A. Closing D is unitReachability's job (structure), not the kind's
    // (policy) — propagation itself must emit nothing.
    const { events } = propagationEventsForFailure(view, statuses(), {
      unit_id: 'A:master', failure_kind: 'unavailable',
    })
    expect(idsOf(events)).not.toContain('D:master')
  })
})

describe('#471 — order-sensitivity is reported, not silent', () => {
  // The pilot's five healthy Library units, including a 24-check P1, survived only because
  // the blocked result.json files were deferred and restored LAST. One different dispatch
  // order and they would have been auto-blocked. Nothing warned.
  it('names the units a fixture failure spared only because they were already terminal', () => {
    const { events, orderSensitive } = propagationEventsForFailure(
      view,
      statuses({ 'B:master': 'pass', 'C:master': 'pass' }),
      { unit_id: 'A:master', failure_kind: 'fixture' },
    )
    expect(idsOf(events)).toEqual(new Set(['D:master']))
    expect(new Set(orderSensitive)).toEqual(new Set(['B:master', 'C:master']))
  })

  it('reports nothing when the outcome does not depend on order', () => {
    const { orderSensitive } = propagationEventsForFailure(view, statuses(), {
      unit_id: 'A:master', failure_kind: 'fixture',
    })
    expect(orderSensitive).toEqual([])
  })

  it('reports for reset and product_assertion too — the terminal filter is shared', () => {
    const resetView = {
      units: UNITS,
      campaigns: [
        { id: 'A', state_mutations: ['S'] },
        { id: 'B', required_initial_state: ['S'] },
        { id: 'C', required_initial_state: ['S'] },
        { id: 'D', depends_on: ['A'] },
      ],
    }
    const { orderSensitive } = propagationEventsForFailure(
      resetView, statuses({ 'B:master': 'pass' }), { unit_id: 'A:master', failure_kind: 'reset' },
    )
    expect(orderSensitive).toEqual(['B:master'])
  })

  it('a kind that propagates nothing is never order-sensitive', () => {
    const { orderSensitive } = propagationEventsForFailure(
      view, statuses({ 'B:master': 'pass' }), { unit_id: 'A:master', failure_kind: 'unavailable' },
    )
    expect(orderSensitive).toEqual([])
  })
})

describe('#472 — P2/P3 withheld only by DISPATCHABLE P0/P1 work', () => {
  // campaignScheduler's own docstring already says "P2/P3 starts only when every RUNNABLE
  // P0/P1 unit is terminal". The code said `pending`, which is not the same thing: a P0/P1
  // pending on an unsatisfied dependency is not competing for a lane, it is parked.
  const p2Units = [
    unit('P0:master', 'P0', { priority: 'P0' }),
    unit('P1dep:master', 'P1dep', { priority: 'P1', depends_on_campaigns: ['P0'] }),
    unit('P2:master', 'P2', { priority: 'P2' }),
  ]
  const p2View = { units: p2Units, campaigns: [] }
  const p2Statuses = (o) => new Map(p2Units.map((u) => [u.unit_id, o[u.unit_id] ?? 'pending']))

  it('withholds P2 while a P0 is genuinely running', () => {
    const runnable = selectRunnableUnits(p2View, p2Statuses({ 'P0:master': 'running' }))
    expect(idsOf(runnable)).not.toContain('P2:master')
  })

  it('withholds P2 while a P0 is pending AND dispatchable', () => {
    const runnable = selectRunnableUnits(p2View, p2Statuses({}))
    expect(idsOf(runnable)).toEqual(new Set(['P0:master']))
  })

  it('releases P2 when the only open P0/P1 is pending but NOT dispatchable', () => {
    // P0 failed, so P1dep can never satisfy its dependency. It stays `pending` but is parked,
    // not queued — it must not withhold the P2 unit.
    const runnable = selectRunnableUnits(p2View, p2Statuses({ 'P0:master': 'fail' }))
    expect(idsOf(runnable)).toEqual(new Set(['P2:master']))
  })

  it('still withholds P2 once the parked P1 becomes dispatchable', () => {
    const runnable = selectRunnableUnits(p2View, p2Statuses({ 'P0:master': 'pass' }))
    expect(idsOf(runnable)).toEqual(new Set(['P1dep:master']))
  })
})
