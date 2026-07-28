// Unit tests for pipeline/stageEntryReconcile.mjs — the disk-is-source-of-truth
// reconcile every stage runs before its handler reads task.json, extracted from
// stageDispatch's main.

import { describe, it, expect } from 'vitest'
import {
  shouldReconcileOnEntry,
  isLegacyLayoutError,
  reconcileBeforeStage,
} from '../../lib/pipeline/stageEntryReconcile.mjs'

describe('shouldReconcileOnEntry', () => {
  it('reconciles for every ordinary stage', () => {
    for (const stage of ['execution', 'review', 'object_creation', 'final_report', 'test_plan']) {
      expect(shouldReconcileOnEntry(stage), stage).toBe(true)
    }
  })

  it('skips init, whose run dir does not exist yet', () => {
    expect(shouldReconcileOnEntry('init')).toBe(false)
  })

  it('skips reconcile, which runs the reconcile itself', () => {
    // Unreachable through main — directVerbs serves this verb and returns first.
    // directVerbs.test.mjs pins that; this pins the predicate's own contract.
    expect(shouldReconcileOnEntry('reconcile')).toBe(false)
  })
})

describe('isLegacyLayoutError', () => {
  it('matches only a LEGACY_LAYOUT-prefixed message', () => {
    expect(isLegacyLayoutError(new Error('LEGACY_LAYOUT: run dir predates the container migration'))).toBe(true)
    expect(isLegacyLayoutError(new Error('ENOENT: no such file'))).toBe(false)
  })

  it('requires the prefix, not a mention anywhere in the message', () => {
    // The distinction is load-bearing: this predicate decides exit 2 (operator
    // action) versus a rethrow (crash). A substring match would reclassify any
    // error whose text happens to quote the code — including one wrapping it.
    expect(isLegacyLayoutError(new Error('wrapped: LEGACY_LAYOUT was raised'))).toBe(false)
  })

  it('does not throw on a stackless or messageless throw value', () => {
    expect(isLegacyLayoutError({})).toBe(false)
  })
})

describe('reconcileBeforeStage', () => {
  it('returns the state untouched, and touches no disk, for a skipped stage', async () => {
    // /nope/does/not/exist would make any real reconcile throw ENOENT. It returning
    // the same object proves the predicate gated the work rather than the work
    // happening to succeed.
    const state = { task: { flags: { headless: true } }, run: {} }
    expect(await reconcileBeforeStage({ stage: 'init', runDir: '/nope/does/not/exist' }, state, null))
      .toBe(state)
    expect(await reconcileBeforeStage({ stage: 'reconcile', runDir: '/nope/does/not/exist' }, state, null))
      .toBe(state)
  })

  it('propagates a non-LEGACY_LAYOUT failure rather than swallowing it', async () => {
    const state = { task: { flags: {} }, run: {} }
    await expect(reconcileBeforeStage({ stage: 'execution', runDir: '/nope/does/not/exist' }, state, null))
      .rejects.toThrow()
  })
})
