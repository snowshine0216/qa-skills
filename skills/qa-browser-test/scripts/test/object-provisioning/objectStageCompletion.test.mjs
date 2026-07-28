// Unit coverage for objectStageCompletion.mjs — the non-dispatching Stage-5
// exit, extracted from runObjectCreation where three call sites re-spelled it.
// The warning texts were previously assertable only by spying on console.warn
// through a full stage run; handoffWarningMessages makes them a return value.
import { describe, it, expect } from 'vitest'
import {
  handoffWarningMessages,
  stageFinishOptions,
} from '../../lib/object-provisioning/objectStageCompletion.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'

const readyComponent = (id) => ({
  component_id: id,
  verified_field: 'row_count',
  status: 'ready',
  verified_at: '2026-07-28T00:00:00.000Z',
  evidence_ref: `screenshots/${id}.png`,
  observed_value: 86,
})

const unreadyComponent = (id) => ({
  component_id: id,
  verified_field: 'row_count',
  status: 'failed',
  verified_at: '2026-07-28T00:00:00.000Z',
  evidence_ref: `screenshots/${id}.png`,
})

describe('handoffWarningMessages', () => {
  it('is empty for a clean handoff — every object terminal, no partials', () => {
    expect(handoffWarningMessages({
      strategy_objects: [{ name: 'a', status: 'created' }, { name: 'b', status: 'failed' }],
      standalone_files: [{ name: 'f', status: 'out_of_scope' }],
    })).toEqual([])
  })

  it('names each non-terminal object with its status, and counts them', () => {
    const [message, ...rest] = handoffWarningMessages({
      strategy_objects: [{ name: 'alpha', status: 'planned' }, { name: 'beta', status: 'created' }],
      standalone_files: [{ name: 'gamma', status: 'in_progress' }],
    })
    expect(rest).toEqual([])
    expect(message).toContain('[object_creation:handoff] 2 object(s) left in non-terminal status')
    expect(message).toContain('"alpha" (status: planned)')
    expect(message).toContain('"gamma" (status: in_progress)')
    expect(message).not.toContain('beta')
  })

  it('reports a missing status as "unknown" and falls back to id when name is absent', () => {
    const [message] = handoffWarningMessages({ strategy_objects: [{ id: 'obj-7' }] })
    expect(message).toContain('"obj-7" (status: unknown)')
  })

  it('does NOT flag partial or failed as non-terminal — both are legitimate terminal states', () => {
    expect(handoffWarningMessages({
      strategy_objects: [{ name: 'a', status: 'partial' }, { name: 'b', status: 'failed' }],
    })).toEqual([])
  })

  it('names the failed component(s) of a partial object, and cites the retry budget', () => {
    const [message, ...rest] = handoffWarningMessages({
      strategy_objects: [{
        name: 'alpha',
        id: 'alpha',
        status: 'partial',
        components: [readyComponent('c1'), unreadyComponent('c2')],
      }],
    })
    expect(rest).toEqual([])
    expect(message).toContain('1 partial object(s) have unverified/failed component(s)')
    expect(message).toContain('"alpha" (failed component(s): c2)')
    expect(message).toContain(`up to ${MAX_SPAWN_ATTEMPTS} attempts`)
  })

  it('emits BOTH messages when a run has a non-terminal object and a gappy partial, non-terminal first', () => {
    const messages = handoffWarningMessages({
      strategy_objects: [
        { name: 'stuck', status: 'planned' },
        { name: 'half', id: 'half', status: 'partial', components: [unreadyComponent('c9')] },
      ],
    })
    expect(messages).toHaveLength(2)
    expect(messages[0]).toContain('left in non-terminal status')
    expect(messages[1]).toContain('unverified/failed component(s)')
  })

  it('works for a sub-object-v1 (matrix) manifest, whose objects live under objects[]', () => {
    const [message] = handoffWarningMessages({
      schema_version: 'sub-object-v1',
      objects: [{ id: 'page-1-obj', status: 'planned' }],
    })
    expect(message).toContain('"page-1-obj" (status: planned)')
  })
})

describe('stageFinishOptions', () => {
  it('completed carries no skipped_reason — the field is absent, not null', () => {
    const opts = stageFinishOptions({ runDir: '/run', anyCreated: true, skippedReason: 'unused' })
    expect(opts).toEqual({ runDir: '/run', status: 'completed' })
    expect('skipped_reason' in opts).toBe(false)
  })

  it('skipped carries the reason', () => {
    expect(stageFinishOptions({ runDir: '/run', anyCreated: false, skippedReason: 'nothing pending' }))
      .toEqual({ runDir: '/run', status: 'skipped', skipped_reason: 'nothing pending' })
  })
})
