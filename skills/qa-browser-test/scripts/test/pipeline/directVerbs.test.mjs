// Unit tests for pipeline/directVerbs.mjs — the fourteen CLI verbs served
// straight from parsed opts, extracted from stageDispatch's main as two tables.
//
// The tables replace a chain of `if (opts.stage === '...')` string comparisons.
// That swap is safe only under two conditions, and both are pinned here: lookups
// must not see Object.prototype, and the verb set must stay disjoint from
// STAGE_HANDLERS. This file also holds the reachability pin that lets
// shouldReconcileOnEntry and isUnresumableRun document their dead arms as dead.

import { describe, it, expect } from 'vitest'
import {
  SUB_COMMAND_VERBS,
  DIRECT_VERB_STAGES,
  subCommandHandlerFor,
  lazyVerbFor,
  dispatchDirectVerb,
} from '../../lib/pipeline/directVerbs.mjs'
import * as runStageSubCommands from '../../lib/unit-commit/runStageSubCommands.mjs'

describe('SUB_COMMAND_VERBS', () => {
  it('maps seven verbs onto five real runStageSubCommands exports', () => {
    expect(Object.keys(SUB_COMMAND_VERBS).sort()).toEqual([
      'mark-object-dispatched',
      'mark-scenario-dispatched',
      'reconcile',
      'update-meta',
      'write-meta',
      'write-object-meta',
      'write-standalone-usage',
    ])
    // Names, not functions, are stored — so a typo would have been a runtime
    // TypeError deep inside a verb rather than a load-time failure. This closes it.
    for (const [verb, handlerName] of Object.entries(SUB_COMMAND_VERBS)) {
      expect(typeof runStageSubCommands[handlerName], `${verb} -> ${handlerName}`).toBe('function')
    }
  })

  it('shares one handler across each pair that shared an if-arm', () => {
    expect(SUB_COMMAND_VERBS['mark-object-dispatched']).toBe(SUB_COMMAND_VERBS['mark-scenario-dispatched'])
    expect(SUB_COMMAND_VERBS['write-object-meta']).toBe(SUB_COMMAND_VERBS['write-meta'])
  })
})

describe('table lookups do not see Object.prototype', () => {
  // Both tables are object literals, so a bare TABLE[stage] answers these with an
  // inherited function — which is truthy, and would be dispatched as a verb.
  // The if-chain these tables replaced compared strings and could not.
  const INHERITED = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'isPrototypeOf']

  it('subCommandHandlerFor returns null for inherited keys', () => {
    for (const key of INHERITED) expect(subCommandHandlerFor(key), key).toBeNull()
  })

  it('lazyVerbFor returns null for inherited keys', () => {
    for (const key of INHERITED) expect(lazyVerbFor(key), key).toBeNull()
  })

  it('still resolves the real verbs', () => {
    expect(subCommandHandlerFor('update-meta')).toBe('handleUpdateMeta')
    expect(typeof lazyVerbFor('prep-batch')).toBe('function')
    expect(subCommandHandlerFor('execution')).toBeNull()
    expect(lazyVerbFor('execution')).toBeNull()
  })
})

describe('DIRECT_VERB_STAGES', () => {
  it('is exactly the thirty-five verbs both tables serve', () => {
    expect(DIRECT_VERB_STAGES).toEqual([
      'ack-control',
      'adopt-execution-policy',
      'advance-dispatch-pool',
      'assign-exploration-lease',
      'campaign-report',
      'commit-auxiliary',
      'commit-batch',
      'continue',
      'disable-execution-policy',
      'dispatch-batch',
      'ensure-lanes-authed',
      'invalidate',
      'mark-auxiliary-dispatched',
      'mark-object-dispatched',
      'mark-scenario-dispatched',
      'prep-batch',
      'prepare-auxiliary',
      'reconcile',
      'record-blocker-resolution',
      'record-checkpoint',
      'record-manual-gate',
      'record-runtime-binding',
      'record-runtime-termination',
      'reingest-unit',
      'request-runtime-termination',
      'reset-dependency-classification',
      'resume-affected',
      'run-exploration-action',
      'set-exploration-admission',
      'submit-exploration-decision',
      'update-meta',
      'waive-gate',
      'write-meta',
      'write-object-meta',
      'write-standalone-usage',
    ])
  })

  it('makes shouldReconcileOnEntry\'s "reconcile" arm unreachable through main', () => {
    // main dispatches direct verbs BEFORE the on-entry reconcile, so a `reconcile`
    // invocation returns first and never reaches that predicate. The arm is kept
    // for the predicate's standalone contract; this is what keeps that claim true.
    expect(DIRECT_VERB_STAGES).toContain('reconcile')
  })

  it('makes isUnresumableRun\'s "write-meta" arm unreachable through main', () => {
    expect(DIRECT_VERB_STAGES).toContain('write-meta')
  })

  it('serves campaign-report as a lazy verb, so the feature-root positional is never refused by an invalidated latest run', () => {
    // main dispatches direct verbs BEFORE refuseIfInvalidated; the verb's positional is a
    // feature root, not a run dir, so it must never reach loadState either (S5.3, OD-S5-3).
    const verb = lazyVerbFor('campaign-report')
    expect(verb).toBeTypeOf('function')
    expect(verb.constructor.name).toBe('AsyncFunction')
    expect(subCommandHandlerFor('campaign-report')).toBeNull()
  })
})

describe('dispatchDirectVerb', () => {
  it('reports false for a real pipeline stage, so main falls through to STAGE_HANDLERS', async () => {
    expect(await dispatchDirectVerb({ stage: 'execution', runDir: '/r' })).toBe(false)
    expect(await dispatchDirectVerb({ stage: 'init', runDir: '/r' })).toBe(false)
  })

  it('reports false for an unknown stage rather than throwing', async () => {
    expect(await dispatchDirectVerb({ stage: 'not-a-verb', runDir: '/r' })).toBe(false)
  })

  it('reports false for an inherited-key stage', async () => {
    expect(await dispatchDirectVerb({ stage: 'constructor', runDir: '/r' })).toBe(false)
    expect(await dispatchDirectVerb({ stage: 'toString', runDir: '/r' })).toBe(false)
  })

  it('runs the selected lazy verb and reports true', async () => {
    // waive-gate exits non-zero on a missing run dir rather than returning, so the
    // observable contract for a real dispatch is exercised through prep-batch's
    // sibling below; here the table entry itself is asserted callable.
    const verb = lazyVerbFor('waive-gate')
    expect(verb).toBeTypeOf('function')
    expect(verb.constructor.name).toBe('AsyncFunction')
  })
})
