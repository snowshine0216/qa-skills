import { describe, expect, it } from 'vitest'
import { planObjectDispatch, resolveObjectLaneLimit } from '../../lib/object-provisioning/objectDispatchPlan.mjs'

const item = (id, overrides = {}) => ({ id, name: id, kind: 'strategy_object', ...overrides })

describe('planObjectDispatch', () => {
  it('preserves serial behavior for LANES=1 and PARALLEL=false', () => {
    expect(resolveObjectLaneLimit({ QA_BROWSER_LANES: '5', QA_BROWSER_PARALLEL: 'false' })).toBe(1)
    expect(resolveObjectLaneLimit({ QA_BROWSER_LANES: '1', QA_BROWSER_PARALLEL: 'true' })).toBe(1)
  })

  it('launches flat independent objects up to the lane cap', () => {
    const result = planObjectDispatch({ pending: [item('a'), item('b'), item('c')], createdIds: [], activeIds: [], laneLimit: 2, matrixActive: false })
    expect(result).toMatchObject({ serialMatrix: false, launches: [item('a'), item('b')], blocked: [] })
  })

  it('holds structured depends_on work until every dependency is created', () => {
    const child = item('child', { depends_on: ['parent'] })
    const blocked = planObjectDispatch({ pending: [child], createdIds: [], activeIds: [], laneLimit: 2, matrixActive: false })
    expect(blocked.launches).toEqual([])
    expect(blocked.blocked).toEqual([{ item: child, reason: 'DEPENDENCY_UNMET', unmet: ['parent'] }])

    const ready = planObjectDispatch({ pending: [child], createdIds: ['parent'], activeIds: [], laneLimit: 2, matrixActive: false })
    expect(ready.launches).toEqual([child])
  })

  it('treats an uncreated parent as a dependency without title heuristics', () => {
    const child = item('child', { parent: 'container' })
    const result = planObjectDispatch({ pending: [child], createdIds: [], activeIds: [], laneLimit: 2, matrixActive: false })
    expect(result.blocked[0]).toMatchObject({ reason: 'DEPENDENCY_UNMET', unmet: ['container'] })
  })

  it('does not overlap a same-object retry with other creation work', () => {
    const retry = item('retry', { attempt: 2 })
    const result = planObjectDispatch({ pending: [item('fresh'), retry], createdIds: [], activeIds: [], laneLimit: 3, matrixActive: false })
    expect(result.launches).toEqual([retry])
    expect(result.blocked).toEqual([{ item: item('fresh'), reason: 'SERIAL_RETRY' }])
  })

  it('waits to launch a retry until every active sibling has left the pool', () => {
    const retry = item('retry', { attempt: 2 })
    const result = planObjectDispatch({
      pending: [retry], createdIds: [], activeIds: ['sibling'], laneLimit: 3, matrixActive: false,
    })
    expect(result.launches).toEqual([])
    expect(result.blocked).toEqual([{ item: retry, reason: 'SERIAL_RETRY_ACTIVE' }])
  })

  it('allows standalone file generation to share the independent pool', () => {
    const file = item('fixture.csv', { kind: 'standalone_file' })
    const result = planObjectDispatch({ pending: [file, item('report')], createdIds: [], activeIds: [], laneLimit: 2, matrixActive: false })
    expect(result.launches).toEqual([file, item('report')])
  })

  it('does not spend an oN browser session lane on a standalone file', () => {
    const file = item('fixture.csv', { kind: 'standalone_file' })
    const result = planObjectDispatch({
      pending: [file, item('report')], createdIds: [], activeIds: [], laneLimit: 2, matrixActive: false,
    })
    expect(result.laneAssignments).toEqual({ report: 1 })
  })

  it('leaves matrix work serial on the shared DB1 path', () => {
    const result = planObjectDispatch({ pending: [item('page-1')], createdIds: [], activeIds: [], laneLimit: 5, matrixActive: true })
    expect(result.serialMatrix).toBe(true)
    expect(result.launches).toEqual([])
    expect(result.blocked).toEqual([{ item: item('page-1'), reason: 'MATRIX_SERIAL' }])
  })

  it('subtracts active object slots and never relaunches an active id', () => {
    const result = planObjectDispatch({ pending: [item('a'), item('b'), item('c')], createdIds: [], activeIds: ['a'], laneLimit: 2, matrixActive: false })
    expect(result.launches).toEqual([item('b')])
  })

  it('assigns a newly filled slot away from an active oN session', () => {
    const result = planObjectDispatch({
      pending: [item('b'), item('c')], createdIds: [], activeIds: ['b'],
      activeSessions: { b: 'qa-R-o2' }, laneLimit: 2, matrixActive: false,
    })
    expect(result.launches).toEqual([item('c')])
    expect(result.laneAssignments).toEqual({ c: 1 })
  })

  it('keeps distinct oN identities while a standalone file frees a staggered slot', () => {
    const first = planObjectDispatch({
      pending: [item('report-a'), item('report-b')], createdIds: [], activeIds: ['fixture.csv'],
      activeSessions: {}, laneLimit: 2, matrixActive: false,
    })
    expect(first.launches).toEqual([item('report-a')])
    expect(first.laneAssignments).toEqual({ 'report-a': 1 })

    const second = planObjectDispatch({
      pending: [item('report-b')], createdIds: [], activeIds: ['report-a'],
      activeSessions: { 'report-a': 'qa-R-o1' }, laneLimit: 2, matrixActive: false,
    })
    expect(second.launches).toEqual([item('report-b')])
    expect(second.laneAssignments).toEqual({ 'report-b': 2 })
  })
})
