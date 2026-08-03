// Unit coverage for objectStageCompletion.mjs — the non-dispatching Stage-5
// exit, extracted from runObjectCreation where three call sites re-spelled it.
// The warning texts were previously assertable only by spying on console.warn
// through a full stage run; handoffWarningMessages makes them a return value.
import { afterEach, describe, it, expect } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  handoffWarningMessages,
  stageFinishOptions,
  objectCompletionMode,
  finishObjectCreation,
} from '../../lib/object-provisioning/objectStageCompletion.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'
import { isInventoryReuseOnly, runObjectCreation } from '../../lib/object-provisioning/objectCreationStage.mjs'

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

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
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

describe('objectCompletionMode', () => {
  it('recognizes only explicitly inventory-backed object sets as reused-only', () => {
    expect(isInventoryReuseOnly([
      { name: 'A', reused_from_inventory: true },
      { name: 'B', feasibility: { creation_route: 'reuse' } },
    ])).toBe(true)
    expect(isInventoryReuseOnly([{ name: 'A', status: 'created' }])).toBe(false)
    expect(isInventoryReuseOnly([])).toBe(false)
  })

  it('skips reused-only inventory when this run made no creator calls', () => {
    expect(objectCompletionMode({ creatorCalls: [], reuseOnly: true })).toMatchObject({
      execution_mode: 'inventory_reuse_skipped',
      expected_llm_calls: 0,
    })
    expect(objectCompletionMode({ creatorCalls: [] }).execution_mode_reason).toBeTruthy()
  })

  it('records agent dispatch and the creator calls made by this run', () => {
    const creatorCalls = [{ object_name: 'Dashboard A', attempt: 1 }]
    expect(objectCompletionMode({ creatorCalls })).toMatchObject({
      execution_mode: 'agent_dispatch',
      creator_calls: creatorCalls,
    })
  })

  it('records a genuine non-reuse no-op without inventing a creator call', () => {
    expect(objectCompletionMode({ creatorCalls: [], reuseOnly: false })).toMatchObject({
      execution_mode: 'deterministic_noop',
      expected_llm_calls: 0,
      creator_calls: [],
    })
  })

  it('closes reused-only object creation as skipped with a complete envelope', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'object-stage-completion-'))
    dirs.push(runDir)
    const state = {
      task: { stages: { object_creation: { status: 'pending' } } },
      run: {},
    }

    const result = await finishObjectCreation(state, {
      runDir,
      anyCreated: true,
      creatorCalls: [],
      reuseOnly: true,
      skippedReason: 'all objects were reused from inventory',
      objectsManifest: { strategy_objects: [{ name: 'Existing Dashboard', status: 'created' }] },
    })

    expect(result.task.stages.object_creation).toMatchObject({
      status: 'skipped',
      skipped_reason: 'all objects were reused from inventory',
      execution_mode: 'inventory_reuse_skipped',
    })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(Date.parse(events[0].timestamp)).toBeLessThanOrEqual(Date.parse(events[1].timestamp))
  })

  it('starts before manifest loading and records an ordered terminal event on parse failure', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'object-stage-failure-'))
    dirs.push(runDir)
    writeFileSync(join(runDir, 'objects_to_create.json'), '{broken json')
    const state = {
      task: { stages: { object_creation: { status: 'pending' } } },
      run: {},
    }

    await expect(runObjectCreation(state, { runDir })).rejects.toThrow(SyntaxError)

    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(Date.parse(events[0].timestamp)).toBeLessThanOrEqual(Date.parse(events[1].timestamp))
  })
})
