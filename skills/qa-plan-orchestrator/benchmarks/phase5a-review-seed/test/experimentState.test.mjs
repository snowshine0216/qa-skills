import { describe, expect, it } from 'vitest'
import {
  assignOpaqueCaseIds,
  buildExecutionSchedule,
  createExperimentState,
  experimentComplete,
  markDispatch,
  nextPendingExecution,
} from '../lib/experimentState.mjs'

describe('experimentState', () => {
  const fixtures = [
    { id: 'fix-a', fixture_digest: 'aaa', path: '/fixtures/fix-a' },
    { id: 'fix-b', fixture_digest: 'bbb', path: '/fixtures/fix-b' },
  ]
  const counterbalance = {
    1: ['control', 'treatment'],
    2: ['treatment', 'control'],
  }

  it('builds AB/BA schedule before arm work and assigns opaque ids once', () => {
    let n = 0
    const { schedule, opaqueToExecution } = assignOpaqueCaseIds(
      buildExecutionSchedule({ fixtures, counterbalance }),
      { createId: () => `opaque-${++n}` },
    )
    expect(schedule).toHaveLength(8)
    expect(schedule.filter((r) => r.fixture_id === 'fix-a' && r.repetition === 1).map((r) => r.arm))
      .toEqual(['control', 'treatment'])
    expect(schedule.filter((r) => r.fixture_id === 'fix-a' && r.repetition === 2).map((r) => r.arm))
      .toEqual(['treatment', 'control'])
    expect(new Set(schedule.map((r) => r.opaque_case_id)).size).toBe(8)
    expect(opaqueToExecution['opaque-1']).toBe(schedule[0].execution_id)

    const resumed = assignOpaqueCaseIds(schedule, { createId: () => 'should-not-run' })
    expect(resumed.schedule.map((r) => r.opaque_case_id)).toEqual(schedule.map((r) => r.opaque_case_id))
  })

  it('tracks next pending, dispatch receipts, and completion', () => {
    const state = createExperimentState({
      experimentId: 'exp-1',
      fixtures,
      counterbalance,
      digests: { code: 'c', agent: 'a', model: 'm', runtime: 'r', evaluator: 'e' },
      createId: () => 'fixed-id',
    })
    // createId reused → collision on opaque ids in this stub; rebuild with unique ids
    const unique = createExperimentState({
      experimentId: 'exp-1',
      fixtures,
      counterbalance,
      digests: { code: 'c', agent: 'a', model: 'm', runtime: 'r', evaluator: 'e' },
      createId: (() => { let i = 0; return () => `id-${++i}` })(),
    })
    const first = nextPendingExecution(unique)
    expect(first.arm).toBe('control')
    const dispatched = markDispatch(unique, first.execution_id, {
      kind: 'phase5a-reviewer',
      manifest_path: '/tmp/m.json',
    })
    expect(nextPendingExecution(dispatched).execution_id).toBe(first.execution_id)
    expect(dispatched.schedule[0].dispatch_receipts).toHaveLength(1)
    expect(experimentComplete(dispatched)).toBe(false)
  })
})
