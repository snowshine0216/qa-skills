import { describe, expect, it } from 'vitest'
import { resolveV3LaneLimit, selectV3PoolLaunches } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { planV3PoolLaunches } from '../../lib/coverage-contract/v3PoolSelection.mjs'
import { deriveLaneSessionName } from '../../lib/browser-session/sessionName.mjs'

describe('selectV3PoolLaunches', () => {
  it('keeps PARALLEL=false and LANES=1 on the serial v3 path', () => {
    expect(resolveV3LaneLimit({ QA_BROWSER_LANES: '5', QA_BROWSER_PARALLEL: 'false' })).toBe(1)
    expect(resolveV3LaneLimit({ QA_BROWSER_LANES: '1' })).toBe(1)
  })

  it('uses the shared event-derived pool decision to fill one free slot beside an active v3 unit', () => {
    const selected = [{ id: 'b' }, { id: 'c' }]
    const events = [{
      kind: 'scenario_start', stage: 'execution', id: 'a', scenario_id: 'a', attempt: 1,
    }]
    expect(selectV3PoolLaunches({ selected, events, laneLimit: 2 }).map((unit) => unit.id)).toEqual(['b'])
  })

  it('launches nothing when active v3 units occupy every slot', () => {
    const selected = [{ id: 'c' }]
    const events = [
      { kind: 'scenario_start', id: 'a', scenario_id: 'a', attempt: 1 },
      { kind: 'scenario_start', id: 'b', scenario_id: 'b', attempt: 1 },
    ]
    expect(selectV3PoolLaunches({ selected, events, laneLimit: 2 })).toEqual([])
  })

  it('treats a later retry start as active after an older attempt ended', () => {
    const events = [
      { kind: 'scenario_start', id: 'a', scenario_id: 'a', attempt: 1 },
      { kind: 'scenario_end', id: 'a', scenario_id: 'a', attempt: 1 },
      { kind: 'scenario_start', id: 'a', scenario_id: 'a', attempt: 2 },
    ]
    expect(selectV3PoolLaunches({ selected: [{ id: 'b' }], events, laneLimit: 1 })).toEqual([])
  })

  it('orders inventory units by their exact wN lane when the active unit occupies w2', () => {
    const runDir = '/tmp/v3-pool'
    const active = { id: 'active', required_user_capabilities: ['active-only'] }
    const replacement = { id: 'replacement', required_user_capabilities: ['replacement-only'] }
    const result = planV3PoolLaunches({
      runDir,
      selected: [replacement],
      scenarios: [active, replacement],
      events: [{ kind: 'scenario_start', id: active.id, scenario_id: active.id, attempt: 1 }],
      dispatches: [{
        unit_id: active.id, generation: 1, session: deriveLaneSessionName(runDir, 2),
        account_username: 'active-user',
      }],
      laneLimit: 2,
    })

    expect(result.laneNumbers).toEqual([1])
    expect(result.inventoryUnits.map((unit) => unit.id)).toEqual(['replacement', 'active'])
    expect(result.reservations).toEqual([
      { lane: 2, unit_id: 'active', username: 'active-user' },
    ])
  })

  it('preserves the active w1 account while filling free w2', () => {
    const runDir = '/tmp/v3-pool'
    const result = planV3PoolLaunches({
      runDir,
      selected: [{ id: 'replacement' }],
      scenarios: [{ id: 'active' }, { id: 'replacement' }],
      events: [{ kind: 'scenario_start', id: 'active', scenario_id: 'active', attempt: 1 }],
      dispatches: [{
        unit_id: 'active', generation: 1, session: deriveLaneSessionName(runDir, 1),
        account_username: 'active-user',
      }],
      laneLimit: 2,
    })

    expect(result.laneNumbers).toEqual([2])
    expect(result.reservations).toEqual([
      { lane: 1, unit_id: 'active', username: 'active-user' },
    ])
  })

  it('fails closed when an active dispatch has no authenticated account identity', () => {
    const runDir = '/tmp/v3-pool'
    expect(() => planV3PoolLaunches({
      runDir,
      selected: [{ id: 'replacement' }],
      scenarios: [{ id: 'active' }, { id: 'replacement' }],
      events: [{ kind: 'scenario_start', id: 'active', scenario_id: 'active', attempt: 1 }],
      dispatches: [{
        unit_id: 'active', generation: 1, session: deriveLaneSessionName(runDir, 2),
      }],
      laneLimit: 2,
    })).toThrow(/authenticated account identity/)
  })

  it('preserves empty lane positions when active w5 leaves w1 free', () => {
    const runDir = '/tmp/v3-pool'
    const replacement = { id: 'replacement' }
    const active = { id: 'active' }
    const result = planV3PoolLaunches({
      runDir,
      selected: [replacement],
      scenarios: [replacement, active],
      events: [{ kind: 'scenario_start', id: active.id, scenario_id: active.id, attempt: 1 }],
      dispatches: [{
        unit_id: active.id, generation: 1, session: deriveLaneSessionName(runDir, 5),
        account_username: 'active-user',
      }],
      laneLimit: 5,
    })

    expect(result.laneNumbers).toEqual([1])
    expect(result.inventoryUnits).toEqual([
      { ...replacement, instance_requirement: 'saved_object' },
      null, null, null, active,
    ])
    expect(result.reservations).toEqual([
      { lane: 5, unit_id: 'active', username: 'active-user' },
    ])
  })

  it('does not launch a retained-live pending unit onto a different free account when the producer is occupied', () => {
    const runDir = '/tmp/v3-pool'
    const consumption = {
      id: 's11-consumption',
      instance_requirement: 'retained_live_instance',
      producer_account_username: 'active-user',
    }
    const authoring = { id: 's12-authoring' }
    const active = { id: 'active' }
    const result = planV3PoolLaunches({
      runDir,
      selected: [consumption, authoring],
      scenarios: [active, consumption, authoring],
      events: [{ kind: 'scenario_start', id: active.id, scenario_id: active.id, attempt: 1 }],
      dispatches: [{
        unit_id: active.id, generation: 1, session: deriveLaneSessionName(runDir, 2),
        account_username: 'active-user',
      }],
      laneLimit: 2,
      laneAccounts: [
        { lane: 1, username: 'other-user' },
        { lane: 2, username: 'active-user' },
      ],
    })

    expect(result.launches.map((unit) => unit.id)).toEqual(['s12-authoring'])
  })

  it('does not launch a retained-live consumer onto a different free account when identity is projected from events', () => {
    const runDir = '/tmp/v3-pool'
    const consumption = { id: 's11-consumption' }
    const authoring = { id: 's12-authoring' }
    const active = { id: 'active' }
    const result = planV3PoolLaunches({
      runDir,
      selected: [consumption, authoring],
      scenarios: [active, consumption, authoring],
      events: [
        { kind: 'scenario_start', id: active.id, scenario_id: active.id, attempt: 1 },
        {
          kind: 'artifact_ready',
          unit_id: 's11-authoring',
          producer_identity: { accountUsername: 'active-user', requirement: 'retained_live_instance' },
        },
      ],
      dispatches: [{
        unit_id: active.id, generation: 1, session: deriveLaneSessionName(runDir, 2),
        account_username: 'active-user',
      }],
      laneLimit: 2,
      laneAccounts: [
        { lane: 1, username: 'other-user' },
        { lane: 2, username: 'active-user' },
      ],
      manifest: {
        execution_units: [
          { id: 's11-authoring', mode: 'authoring' },
          { id: 's11-consumption', mode: 'consumption', instance_requirement: 'retained_live_instance' },
          { id: 's12-authoring', mode: 'authoring' },
        ],
        dependencies: [{ from: 's11-authoring', to: 's11-consumption', type: 'requires_artifact' }],
      },
    })

    expect(result.launches.map((unit) => unit.id)).toEqual(['s12-authoring'])
  })
})
