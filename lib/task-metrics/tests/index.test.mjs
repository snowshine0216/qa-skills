import { describe, it, expect } from 'vitest'
import * as api from '../index.mjs'

describe('lib/task-metrics index', () => {
  it('re-exports the contract API', () => {
    const names = ['SCHEMA', 'validateTaskMetrics', 'taskMetricsSlug', 'taskMetricsPath', 'appendAttempt', 'totalsOf', 'writeTaskMetrics', 'readTaskMetrics', 'costSessionUsage', 'subagentTaskOf', 'costSession']
    expect(names.filter((n) => !(n in api))).toEqual([])
  })

  it('re-exports the shared record-builder helpers', () => {
    const names = ['unstampedAttempt', 'unstampedCount', 'usageStepOf', 'harnessVersionOf', 'stampedSessionsOf', 'thinkingEffortOf', 'joinEfforts', 'THINKING_EFFORT']
    expect(names.filter((n) => !(n in api))).toEqual([])
  })
})
