import { describe, expect, it } from 'vitest'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { isCompletedShortCircuit } from '../../lib/pipeline/stageResumeGuards.mjs'
import {
  reopenForContinuation,
  stageAttemptFor,
} from '../../lib/run-context/continuationState.mjs'

const NOW = '2026-09-16T18:00:00.000Z'
const FINALIZED_AT = '2026-09-16T00:00:00Z'
const PRIOR_RUN = '/tmp/strategy-test/BCIN-9446'
const SEGMENT_RUN = '/tmp/strategy-test/segment-02/BCIN-9446'
const UNION = 'scenario-01--Library-Report--authoring,scenario-01--Library-Report--consumption,scenario-02--Library-Report--consumption'
const REOPENED = ['object_creation', 'execution', 'knowledge_save', 'final_report']
const UNTOUCHED = [
  'init', 'dependency_classification', 'profile_collection', 'test_objects_manifest',
  'test_plan', 'review', 'user_plan_approval',
]

function completedTask() {
  const task = defaultTask('BCIN-9446', 'plan.md', null, { scenario_filter: 'priority:P0' })
  return {
    ...task,
    status: 'completed',
    stages: Object.fromEntries(Object.entries(task.stages).map(([key, stage]) => [key, {
      ...stage, status: 'completed', started_at: '2026-09-16T00:00:00Z', completed_at: FINALIZED_AT,
    }])),
  }
}

describe('continuationState', () => {
  it('reopenForContinuation resets object_creation, execution, knowledge_save and final_report, reopens the task, rebinds the strategy-test run and parks finalized_at', () => {
    const task = completedTask()
    const run = {
      ...defaultRun('BCIN-9446'),
      strategy_test_run_dir: PRIOR_RUN,
      strategy_test_run_checkout: '/repo',
      finalized_at: FINALIZED_AT,
    }
    const reopened = reopenForContinuation(task, run, {
      segment: 2,
      unionExpression: UNION,
      expression: 'scenario-02--Library-Report--consumption',
      addedIds: ['scenario-02--Library-Report--consumption'],
      addedScenarioIds: ['scenario-02'],
      undeferredAliases: ['RPT_NormalObjectPrompt__x36'],
      deltaAliases: ['RPT_NormalObjectPrompt__x36'],
      planSha256: 'a'.repeat(64),
      envIdentitySha256: 'c'.repeat(64),
      now: NOW,
      strategyTestRunDir: SEGMENT_RUN,
      repoRoot: '/repo',
      archived: ['continuation/segment-01/final_report.md'],
    })

    for (const stage of REOPENED) {
      expect(reopened.task.stages[stage]).toEqual({ status: 'pending', started_at: null, completed_at: null })
    }
    for (const stage of UNTOUCHED) {
      expect(reopened.task.stages[stage]).toEqual(task.stages[stage])
    }
    expect(reopened.task.status).toBe('in_progress')
    expect(reopened.task.flags.scenario_filter).toBe(UNION)
    expect(reopened.task.continuation).toEqual({
      segment: 2, opened_at: NOW, reopened_stages: REOPENED,
    })
    expect(reopened.run.strategy_test_run_dir).toBe(SEGMENT_RUN)
    expect(reopened.run.finalized_at).toBe(null)
    expect(reopened.run.continuations[0]).toMatchObject({
      segment: 2,
      previous_strategy_test_run_dir: PRIOR_RUN,
      strategy_test_run_dir: SEGMENT_RUN,
      superseded_finalized_at: FINALIZED_AT,
      reopened_stages: REOPENED,
    })
    expect(isCompletedShortCircuit(reopened.task, 'execution')).toBe(false)
    expect(stageAttemptFor(reopened.task, 'execution')).toBe(2)
    expect(stageAttemptFor(reopened.task, 'init')).toBe(1)
  })

  it('stageAttemptFor answers the segment index for reopened stages and 1 otherwise', () => {
    const task = {
      continuation: { segment: 2, opened_at: NOW, reopened_stages: REOPENED },
    }
    expect(stageAttemptFor(task, 'object_creation')).toBe(2)
    expect(stageAttemptFor(task, 'execution')).toBe(2)
    expect(stageAttemptFor(task, 'knowledge_save')).toBe(2)
    expect(stageAttemptFor(task, 'final_report')).toBe(2)
    expect(stageAttemptFor(task, 'init')).toBe(1)
    expect(stageAttemptFor(task, 'review')).toBe(1)
    expect(stageAttemptFor({}, 'execution')).toBe(1)
    expect(stageAttemptFor(null, 'execution')).toBe(1)
  })
})
