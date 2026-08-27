// The 2026-07-28 runExecution decomposition (565 -> under the 50-line function
// threshold) extracted four pure decisions that were previously unreachable
// except by driving the whole stage through a real subprocess. Each one below
// was SIMPLIFIED during the extraction, not merely moved, so each is pinned here
// directly rather than left to the 13 subprocess-level suites to cover by
// implication.
import { describe, it, expect } from 'vitest'
import { resolveUnitOutcome } from '../../lib/scenario-execution/consumeScenarioResults.mjs'
import { resolveTestableScope } from '../../lib/scenario-execution/executionBatchSelection.mjs'
import { scenariosFromTaskState } from '../../lib/scenario-execution/executionScenarioRebuild.mjs'
import { tallyScenarioStatuses } from '../../lib/progress-tracking/legacyProgressProjection.mjs'
import { buildPrerequisites } from '../../lib/progress-tracking/legacyProgressInit.mjs'
import { taskAfterAbsenceSelection } from '../../lib/pipeline/executionStage.mjs'

describe('taskAfterAbsenceSelection — synthetic units are consumed before dispatch/complete', () => {
  it('uses the selection projection and preserves the pre-selection task only as a compatibility fallback', () => {
    const staged = { scenarios: [{ id: 'scenario-03', status: 'pending' }] }
    const projected = { scenarios: [{ id: 'scenario-03', status: 'fail' }] }
    expect(taskAfterAbsenceSelection({ task: projected }, staged)).toBe(projected)
    expect(taskAfterAbsenceSelection({}, staged)).toBe(staged)
  })
})

describe('resolveUnitOutcome — the consume loop\'s status decision', () => {
  it('D2: a missing or off-enum result.status resolves to blocked, never silently to pass', () => {
    expect(resolveUnitOutcome({}, null, {}).resolvedStatus).toBe('blocked')
    expect(resolveUnitOutcome({ status: 'not-a-status' }, null, {}).resolvedStatus).toBe('blocked')
  })

  it('passes a well-formed status through unchanged', () => {
    expect(resolveUnitOutcome({ status: 'pass' }, null, {}).resolvedStatus).toBe('pass')
    expect(resolveUnitOutcome({ status: 'fail' }, null, {}).resolvedStatus).toBe('fail')
  })

  it('meta-derived degradation takes precedence over whatever the result claimed', () => {
    const outcome = resolveUnitOutcome({ status: 'pass' }, { fallback_used: true }, {})
    expect(outcome).toMatchObject({ fallbackUsed: true, degraded: true, resolvedStatus: 'degraded' })
  })

  it('ALLOW_FALLBACK=1 keeps the fallback visible but stops it degrading the unit', () => {
    const outcome = resolveUnitOutcome({ status: 'pass' }, { fallback_used: true }, { ALLOW_FALLBACK: '1' })
    expect(outcome).toMatchObject({ fallbackUsed: true, degraded: false, resolvedStatus: 'pass' })
  })

  // The extraction folded the call sites' `statusReason && !degraded` guard into this
  // function, so both the task.json patch and the scenario_end event read one value.
  // A degraded unit's reason is the fallback, not whatever the result claimed.
  it('suppresses the result-derived status_reason for a degraded unit, and keeps it otherwise', () => {
    expect(resolveUnitOutcome({}, { fallback_used: true }, {}).statusReason).toBeNull()
    expect(resolveUnitOutcome({}, null, {}).statusReason).toBeTruthy()
  })

  it('reads ALLOW_FALLBACK from the passed env, not the ambient process', () => {
    const prior = process.env.ALLOW_FALLBACK
    process.env.ALLOW_FALLBACK = '1'
    try {
      expect(resolveUnitOutcome({ status: 'pass' }, { fallback_used: true }, {}).degraded).toBe(true)
    } finally {
      if (prior === undefined) delete process.env.ALLOW_FALLBACK
      else process.env.ALLOW_FALLBACK = prior
    }
  })
})

describe('resolveTestableScope — honouring an explicit scenario filter', () => {
  const allTestable = [{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }]
  const requestedTestable = [{ id: 'u1' }]

  it('ignores the filter entirely when none was given', () => {
    const statusById = new Map([['u1', 'pending']])
    expect(resolveTestableScope({ allTestable, requestedTestable, statusById, scenarioFilter: null }))
      .toEqual({ testable: allTestable, scoped: false })
  })

  it('keeps the requested scope while it still holds runnable work', () => {
    for (const live of ['pending', 'error']) {
      const statusById = new Map([['u1', live]])
      expect(resolveTestableScope({ allTestable, requestedTestable, statusById, scenarioFilter: 'u1' }))
        .toEqual({ testable: requestedTestable, scoped: true })
    }
  })

  // Previously expressed as `testable !== allTestable`, a reference comparison that only
  // worked because filterByIds always returns a fresh array. `scoped` states the fact the
  // caller actually needs, so the fallback no longer depends on array identity.
  it('keeps the requested scope once every requested unit is terminal', () => {
    const statusById = new Map([['u1', 'pass']])
    expect(resolveTestableScope({ allTestable, requestedTestable, statusById, scenarioFilter: 'u1' }))
      .toEqual({ testable: requestedTestable, scoped: true })
  })

  it('keeps an empty requested scope instead of expanding to unrelated work', () => {
    const statusById = new Map()
    expect(resolveTestableScope({ allTestable, requestedTestable, statusById, scenarioFilter: 'u1' }))
      .toEqual({ testable: requestedTestable, scoped: true })
  })
})

describe('tallyScenarioStatuses — the v1 Status Summary counts', () => {
  it('counts the three terminal buckets separately', () => {
    expect(tallyScenarioStatuses([
      { status: 'pass' }, { status: 'pass' }, { status: 'fail' }, { status: 'blocked' },
    ])).toEqual({ pass: 2, fail: 1, blocked: 1, pending: 0 })
  })

  // The original expression was `includes(s.status) ? s.status : s.status === 'pending' ?
  // 'pending' : 'pending'` — a ternary whose two arms were identical. Every non-terminal
  // status has always counted as pending; this pins that, including the statuses the v1
  // header has no column for.
  it('counts every non-terminal status as pending, including error/degraded/in_progress', () => {
    expect(tallyScenarioStatuses([
      { status: 'pending' }, { status: 'error' }, { status: 'degraded' },
      { status: 'in_progress' }, { status: undefined },
    ])).toEqual({ pass: 0, fail: 0, blocked: 0, pending: 5 })
  })

  it('returns a zeroed tally for an empty run rather than an empty object', () => {
    expect(tallyScenarioStatuses([])).toEqual({ pass: 0, fail: 0, blocked: 0, pending: 0 })
  })

  it('does not mutate the scenarios it counts', () => {
    const scenarios = [{ status: 'pass' }, { status: 'error' }]
    const snapshot = JSON.parse(JSON.stringify(scenarios))
    tallyScenarioStatuses(scenarios)
    expect(scenarios).toEqual(snapshot)
  })
})

describe('buildPrerequisites — the v1 progress header dependency block', () => {
  const file = (name) => ({ name, created: true })
  const object = (name) => ({ name, object_type: 'report', target_location: '/Public', created: true })

  it('reports the dependencyType for each combination of the two kinds', () => {
    const kind = (standalone_files, strategy_objects) =>
      buildPrerequisites({ standalone_files, strategy_objects }).dependencyType
    expect(kind([file('a.csv')], [object('R')])).toBe('files_and_objects')
    expect(kind([file('a.csv')], [])).toBe('files_only')
    expect(kind([], [object('R')])).toBe('objects_only')
    expect(kind([], [])).toBe('none')
  })

  it('treats a missing manifest as no dependencies at all', () => {
    expect(buildPrerequisites(null)).toEqual({ standalone: [], platform: [], dependencyType: 'none' })
    expect(buildPrerequisites(undefined).dependencyType).toBe('none')
    expect(buildPrerequisites({}).dependencyType).toBe('none')
  })

  it('derives a standalone file extension from the last dot, and empty when there is none', () => {
    const { standalone } = buildPrerequisites({ standalone_files: [file('report.final.csv'), file('README')] })
    expect(standalone.map((s) => s.file_extension)).toEqual(['.csv', ''])
    expect(standalone.map((s) => s.object_name)).toEqual(['report.final.csv', 'README'])
  })

  it('carries each platform object\'s type and save location through', () => {
    const { platform } = buildPrerequisites({ strategy_objects: [object('Sales Report')] })
    expect(platform[0]).toMatchObject({
      object_name: 'Sales Report', object_type: 'report', save_location: '/Public',
    })
  })
})

describe('scenariosFromTaskState — the no-progress-document view', () => {
  it('marks every tracked unit testable and defaults its steps', () => {
    expect(scenariosFromTaskState({ scenarios: [{ id: 'u1' }, { id: 'u2', steps: [{ n: 1 }] }] }))
      .toEqual([
        { id: 'u1', testable: true, steps: [] },
        { id: 'u2', testable: true, steps: [{ n: 1 }] },
      ])
  })

  it('tolerates a task with no scenarios array', () => {
    expect(scenariosFromTaskState({})).toEqual([])
  })

  it('does not mutate the task it reads', () => {
    const task = { scenarios: [{ id: 'u1' }] }
    scenariosFromTaskState(task)
    expect(task.scenarios[0]).toEqual({ id: 'u1' })
  })
})
