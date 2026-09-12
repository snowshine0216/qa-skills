import { describe, expect, it } from 'vitest'
import {
  PARENT_IDLE_MS,
  SCHEDULER_WAIT_REASONS,
  classifySchedulerWait,
  lastProgressOrSpawnAt,
  waitInputFromBlocked,
} from '../../lib/coverage-contract/schedulerWaitReason.mjs'

const CONSUMPTION = [
  'scenario-17--Library-Report--consumption',
  'scenario-18--Library-Report--consumption',
  'scenario-19--Library-Report--consumption',
]

const base = (overrides = {}) => ({
  launched_unit_ids: [],
  eligible_unit_ids: [],
  inflight_unit_ids: [],
  affinity_skipped_ids: [],
  termination_required: false,
  available_lanes: 1,
  last_progress_or_spawn_at: null,
  now: '2026-09-11T00:33:59.899Z',
  outstanding: false,
  unmet_artifact_ids: [],
  ...overrides,
})

describe('PARENT_IDLE_MS', () => {
  it('is a 15-minute floor', () => {
    expect(PARENT_IDLE_MS).toBe(15 * 60 * 1000)
  })
})

describe('classifySchedulerWait', () => {
  it('uses only the closed reason set', () => {
    const reasons = [
      classifySchedulerWait(base({ launched_unit_ids: ['a'] })).reason,
      classifySchedulerWait(base({ inflight_unit_ids: ['a'], outstanding: true })).reason,
      classifySchedulerWait(base({
        eligible_unit_ids: ['a'], affinity_skipped_ids: ['a'], outstanding: true,
      })).reason,
      classifySchedulerWait(base({
        eligible_unit_ids: ['a'], available_lanes: 0, outstanding: true,
      })).reason,
      classifySchedulerWait(base({ termination_required: true, outstanding: true })).reason,
      classifySchedulerWait(base({ outstanding: true })).reason,
      classifySchedulerWait(base({
        outstanding: true, unmet_artifact_ids: ['consumer'],
      })).reason,
      classifySchedulerWait(base()).reason,
      classifySchedulerWait(base({
        last_progress_or_spawn_at: '2026-09-10T13:51:12.016Z',
        eligible_unit_ids: CONSUMPTION,
        launched_unit_ids: CONSUMPTION,
        outstanding: true,
      })).reason,
    ]
    expect(new Set(SCHEDULER_WAIT_REASONS)).toEqual(new Set([
      'launched', 'awaiting_inflight', 'unmet_artifact', 'affinity_wait',
      'no_free_lane', 'termination_fence', 'deadlock', 'parent_idle_after_spawn',
      'complete',
    ]))
    expect(reasons.every((reason) => SCHEDULER_WAIT_REASONS.includes(reason))).toBe(true)
  })

  it('classifies the 9446 10h43m resume as parent_idle_after_spawn even when this tick launches', () => {
    const result = classifySchedulerWait(base({
      last_progress_or_spawn_at: '2026-09-10T13:51:12.016Z',
      now: '2026-09-11T00:33:59.899Z',
      eligible_unit_ids: CONSUMPTION,
      launched_unit_ids: CONSUMPTION,
      outstanding: true,
    }))
    expect(result.reason).toBe('parent_idle_after_spawn')
    expect(result.reason).not.toBe('unmet_artifact')
    expect(result.reason).not.toBe('launched')
    expect(result.eligible_unit_ids).toEqual(CONSUMPTION)
    expect(result.launched_unit_ids).toEqual(CONSUMPTION)
  })

  it('does not treat a 14-minute gap with eligible work as parent idle', () => {
    const result = classifySchedulerWait(base({
      last_progress_or_spawn_at: '2026-09-11T00:19:59.899Z',
      now: '2026-09-11T00:33:59.899Z',
      eligible_unit_ids: CONSUMPTION,
      launched_unit_ids: CONSUMPTION,
      outstanding: true,
    }))
    expect(result.reason).toBe('launched')
    expect(result.reason).not.toBe('parent_idle_after_spawn')
  })

  it('treats an exact 15-minute gap with eligible work as parent idle', () => {
    const result = classifySchedulerWait(base({
      last_progress_or_spawn_at: '2026-09-11T00:18:59.899Z',
      now: '2026-09-11T00:33:59.899Z',
      eligible_unit_ids: ['a'],
      launched_unit_ids: ['a'],
    }))
    expect(result.reason).toBe('parent_idle_after_spawn')
  })

  it('prefers termination_fence over launched when the parent-idle floor is not met', () => {
    expect(classifySchedulerWait(base({
      termination_required: true,
      launched_unit_ids: ['a'],
      eligible_unit_ids: ['a'],
      outstanding: true,
    })).reason).toBe('termination_fence')
  })

  it('reports launched when this tick starts work', () => {
    expect(classifySchedulerWait(base({
      launched_unit_ids: ['a'],
      eligible_unit_ids: ['a', 'b'],
      outstanding: true,
    })).reason).toBe('launched')
  })

  it('reports awaiting_inflight while units occupy lanes', () => {
    expect(classifySchedulerWait(base({
      inflight_unit_ids: ['a'],
      outstanding: true,
    })).reason).toBe('awaiting_inflight')
  })

  it('reports affinity_wait when a retained-live unit is skipped and nothing launches', () => {
    expect(classifySchedulerWait(base({
      eligible_unit_ids: ['s11-consumption'],
      affinity_skipped_ids: ['s11-consumption'],
      outstanding: true,
    })).reason).toBe('affinity_wait')
  })

  it('reports no_free_lane when eligible work remains and every lane is taken', () => {
    expect(classifySchedulerWait(base({
      eligible_unit_ids: ['b'],
      available_lanes: 0,
      outstanding: true,
    })).reason).toBe('no_free_lane')
  })

  it('reports unmet_artifact when outstanding work is blocked on requires_artifact', () => {
    expect(classifySchedulerWait(base({
      outstanding: true,
      unmet_artifact_ids: ['scenario-17--Library-Report--consumption'],
    })).reason).toBe('unmet_artifact')
  })

  it('reports deadlock when outstanding work has no inflight, eligible, or artifact block', () => {
    expect(classifySchedulerWait(base({ outstanding: true })).reason).toBe('deadlock')
  })

  it('reports complete when nothing is owed and nothing launches', () => {
    expect(classifySchedulerWait(base()).reason).toBe('complete')
  })

  it('does not mutate the input arrays', () => {
    const eligible_unit_ids = ['a']
    const launched_unit_ids = ['a']
    const input = base({ eligible_unit_ids, launched_unit_ids, outstanding: true })
    classifySchedulerWait(input)
    expect(eligible_unit_ids).toEqual(['a'])
    expect(launched_unit_ids).toEqual(['a'])
    expect(input.eligible_unit_ids).toBe(eligible_unit_ids)
  })
})

describe('lastProgressOrSpawnAt', () => {
  it('returns the last progress or spawn timestamp', () => {
    expect(lastProgressOrSpawnAt([
      { kind: 'artifact_ready', timestamp: '2026-09-10T13:51:11.000Z' },
      { kind: 'progress', timestamp: '2026-09-10T13:51:12.016Z' },
      { kind: 'scenario_end', timestamp: '2026-09-10T13:50:22.266Z' },
    ])).toBe('2026-09-10T13:51:12.016Z')
  })
})

describe('waitInputFromBlocked', () => {
  it('does not treat terminal units as outstanding work', () => {
    const blocked = new Map([
      ['done', { code: 'TERMINAL_STATE', detail: { status: 'pass' } }],
    ])
    const input = waitInputFromBlocked(blocked)
    expect(input.outstanding).toBe(false)
    expect(classifySchedulerWait(input).reason).toBe('complete')
  })

  it('maps requires_artifact DEPENDENCY_UNMET to unmet_artifact_ids', () => {
    const blocked = new Map([
      ['consumer', {
        code: 'DEPENDENCY_UNMET',
        detail: { type: 'requires_artifact', from: 'authoring', to: 'consumer' },
      }],
    ])
    const input = waitInputFromBlocked(blocked)
    expect(input.unmet_artifact_ids).toEqual(['consumer'])
    expect(classifySchedulerWait(input).reason).toBe('unmet_artifact')
  })
})

