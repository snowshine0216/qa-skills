// Unit tests for the STAGE_HANDLERS table and its lookup in
// pipeline/stageDispatch.mjs, plus the invariant that ties it to
// pipeline/directVerbs.mjs.
//
// The lookup was a bare STAGE_HANDLERS[opts.stage] until main was decomposed.
// That is the defect these tests exist for; see stageHandlerFor's own comment.

import { describe, it, expect } from 'vitest'
import { STAGE_HANDLERS, stageHandlerFor } from '../../lib/pipeline/stageDispatch.mjs'
import { DIRECT_VERB_STAGES } from '../../lib/pipeline/directVerbs.mjs'

describe('STAGE_HANDLERS', () => {
  it('wires all fourteen stages to real functions', () => {
    expect(Object.keys(STAGE_HANDLERS).sort()).toEqual([
      'dependency_classification',
      'execution',
      'final_report',
      'github_issues',
      'init',
      'knowledge_save',
      'object_creation',
      'profile_collection',
      'repro_report',
      'review',
      'suggestion_generation',
      'test_objects_manifest',
      'test_plan',
      'user_plan_approval',
    ])
    for (const [stage, handler] of Object.entries(STAGE_HANDLERS)) {
      expect(typeof handler, stage).toBe('function')
    }
  })

  it('shares no name with a direct verb', () => {
    // main dispatches direct verbs first and returns. A stage name appearing in
    // both tables would therefore never reach its handler — the stage would look
    // wired and silently never run.
    const overlap = Object.keys(STAGE_HANDLERS).filter((stage) => DIRECT_VERB_STAGES.includes(stage))
    expect(overlap).toEqual([])
  })
})

describe('stageHandlerFor', () => {
  it('resolves a real stage to its handler', () => {
    expect(stageHandlerFor('execution')).toBe(STAGE_HANDLERS.execution)
    expect(stageHandlerFor('init')).toBe(STAGE_HANDLERS.init)
  })

  it('returns null for an unknown stage', () => {
    expect(stageHandlerFor('nope')).toBeNull()
    expect(stageHandlerFor('')).toBeNull()
    expect(stageHandlerFor(undefined)).toBeNull()
  })

  it('returns null for every Object.prototype member', () => {
    // Previously each of these resolved to an inherited function. Being truthy,
    // it skipped the "Unknown stage" exit and was then INVOKED as a stage
    // handler: Object(state, stageOpts) returns state, which main saved. The run
    // exited 0 having silently done nothing at all.
    for (const key of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', 'isPrototypeOf', 'toLocaleString']) {
      expect(stageHandlerFor(key), key).toBeNull()
    }
  })

  it('does not resolve a stage inherited via __proto__', () => {
    expect(stageHandlerFor('__proto__')).toBeNull()
  })
})
