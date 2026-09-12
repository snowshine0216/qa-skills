// #472 — a normal poll tick must not read as a stage failure.
//
// BCIN-8194's trace.jsonl:350 carries a real `lifecycle: "fail"` for the execution stage at
// 01:21:38Z, error "coverage-contract v3 has non-terminal units but none are runnable;
// inspect dependency and journal state". At that instant campaign_72803d26:master (P0,
// dispatched 23:25:33Z) and campaign_9d8b153a:master (P1, dispatched 23:33:02Z) were both
// still mid-flight in their subagents; neither resolved until 01:36:29Z. Nothing was
// deadlocked — the correct behaviour was to wait, and the orchestrator did exactly that,
// re-entering 89 seconds later. The stage `fail` was pure noise, and indistinguishable in
// trace.jsonl from a genuine dependency deadlock.
import { describe, it, expect } from 'vitest'
import { classifyIdleDispatch, deadlockMessage, waitReasonFromIdleKind } from '../../lib/coverage-contract/v3IdleDispatch.mjs'

const unit = (id, extra = {}) => ({ unit_id: id, campaign_id: id.split(':')[0], ...extra })
const UNITS = [unit('a:master'), unit('b:master'), unit('c:master')]
const view = { units: UNITS, campaigns: [] }
const statuses = (o) => new Map(UNITS.map((u) => [u.unit_id, o[u.unit_id] ?? 'pass']))

describe('classifyIdleDispatch', () => {
  it('reports awaiting-inflight while any unit is running — the pilot\'s 01:21:38Z tick', () => {
    const result = classifyIdleDispatch(view, statuses({ 'a:master': 'running', 'b:master': 'running' }))
    expect(result.kind).toBe('awaiting-inflight')
    expect(result.units).toEqual(['a:master', 'b:master'])
    expect(waitReasonFromIdleKind(result.kind)).toBe('awaiting_inflight')
  })

  it('keeps running units awaiting_inflight on the persisted wait reason', () => {
    const result = classifyIdleDispatch(view, statuses({ 'a:master': 'running' }))
    expect(result.kind).toBe('awaiting-inflight')
    expect(waitReasonFromIdleKind(result.kind)).toBe('awaiting_inflight')
    expect(waitReasonFromIdleKind('deadlock')).toBe('deadlock')
  })

  it('reports deadlock when work is outstanding and nothing is in flight', () => {
    const result = classifyIdleDispatch(view, statuses({ 'a:master': 'pending' }))
    expect(result).toEqual({ kind: 'deadlock', units: ['a:master'] })
  })

  it('prefers awaiting-inflight when both a running and a parked unit exist', () => {
    // A pending unit behind a running one is not a deadlock — the running unit may unlock it.
    const result = classifyIdleDispatch(view, statuses({ 'a:master': 'running', 'b:master': 'pending' }))
    expect(result.kind).toBe('awaiting-inflight')
  })

  it('reports complete when nothing is outstanding', () => {
    expect(classifyIdleDispatch(view, statuses({}))).toEqual({ kind: 'complete', units: [] })
  })

  it('does not count dormant conditional canaries as outstanding work', () => {
    // `conditional` is not a completion blocker (statusAggregate.mjs) — a canary that never
    // unlocked is an expected terminal state, not a stranded unit (#470).
    expect(classifyIdleDispatch(view, statuses({ 'a:master': 'conditional' })).kind).toBe('complete')
  })

  it('does not count blocked/unsupported/deferred units as outstanding work', () => {
    const result = classifyIdleDispatch(view, statuses({
      'a:master': 'blocked', 'b:master': 'unsupported', 'c:master': 'deferred',
    }))
    expect(result.kind).toBe('complete')
  })
})

describe('deadlockMessage', () => {
  it('names the stuck units, so the operator does not cross-reference timestamps by hand', () => {
    const message = deadlockMessage(['a:master', 'b:master'])
    expect(message).toContain('a:master')
    expect(message).toContain('b:master')
    expect(message).toMatch(/none are runnable/)
  })
})
