// Unit tests for pipeline/stageResumeGuards.mjs — the two guards standing
// between a loaded state and its stage handler, extracted from stageDispatch's
// main. Both were previously inline conditions no test could reach.

import { describe, it, expect } from 'vitest'
import {
  isUnresumableRun,
  isCompletedShortCircuit,
  POST_COMPLETION_STAGES,
  UNRESUMABLE_RUN_MESSAGE,
} from '../../lib/pipeline/stageResumeGuards.mjs'

const stateWith = (strategyTestRunDir) => ({ run: { strategy_test_run_dir: strategyTestRunDir } })

describe('isUnresumableRun', () => {
  it('rejects a run whose strategy_test_run_dir is null, undefined, or empty', () => {
    expect(isUnresumableRun(stateWith(null), 'execution')).toBe(true)
    expect(isUnresumableRun(stateWith(undefined), 'execution')).toBe(true)
    expect(isUnresumableRun(stateWith(''), 'execution')).toBe(true)
  })

  it('accepts a run that has one', () => {
    expect(isUnresumableRun(stateWith('/tmp/st-run'), 'execution')).toBe(false)
  })

  it('accepts a run dir literally named "0"', () => {
    // The guard is `== null || === ''`, not `!dir`, precisely so this stays
    // resumable. A falsy-check rewrite reads identically and breaks exactly here.
    expect(isUnresumableRun(stateWith('0'), 'execution')).toBe(false)
  })

  it('exempts init, which is the stage that sets the value', () => {
    expect(isUnresumableRun(stateWith(null), 'init')).toBe(false)
  })

  it('exempts write-meta', () => {
    // Unreachable through main — directVerbs serves write-meta and returns first.
    // directVerbs.test.mjs pins that; this pins the predicate's own contract.
    expect(isUnresumableRun(stateWith(null), 'write-meta')).toBe(false)
  })

  it('carries an operator-actionable message naming the field and the recovery', () => {
    expect(UNRESUMABLE_RUN_MESSAGE).toContain('strategy_test_run_dir')
    expect(UNRESUMABLE_RUN_MESSAGE).toContain('run.sh --qa-plan')
  })
})

describe('isCompletedShortCircuit', () => {
  const completed = { stages: { final_report: { status: 'completed' } } }
  const skipped = { stages: { final_report: { status: 'skipped' } } }
  const running = { stages: { final_report: { status: 'pending' } } }

  it('short-circuits a tracked stage on a finished run', () => {
    expect(isCompletedShortCircuit(completed, 'execution')).toBe(true)
    expect(isCompletedShortCircuit(skipped, 'execution')).toBe(true)
  })

  it('never short-circuits a run that is still going', () => {
    expect(isCompletedShortCircuit(running, 'execution')).toBe(false)
    expect(isCompletedShortCircuit(running, 'repro_report')).toBe(false)
  })

  it('lets the untracked post-completion stages run on a finished run', () => {
    // These two are rebuilt unconditionally from what the run already produced,
    // so a completed run must still admit them — that is the whole exception.
    expect(isCompletedShortCircuit(completed, 'repro_report')).toBe(false)
    expect(isCompletedShortCircuit(completed, 'suggestion_generation')).toBe(false)
  })

  it('exempts exactly the two post-completion stages and no others', () => {
    expect([...POST_COMPLETION_STAGES].sort()).toEqual(['repro_report', 'suggestion_generation'])
    for (const stage of ['final_report', 'github_issues', 'knowledge_save', 'review']) {
      expect(isCompletedShortCircuit(completed, stage)).toBe(true)
    }
  })
})
