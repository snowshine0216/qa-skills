import { describe, expect, it } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { chooseCosts } from '../../lib/backfill/choose.mjs'
import { groupRuns } from '../../lib/backfill/runs.mjs'
import { buildSharedRecord } from '../../lib/backfill/sharedRecord.mjs'
import { indexUsageRows } from '../../lib/backfill/usageIndex.mjs'
import { LEDGER_ROWS, stampsOf } from './fixtures/ledgerFixture.mjs'

const unit = (extra = {}) => ({
  skill: 'defect-verify', runtime: 'claude', sessionId: 's9', part: 'g1', taskId: 'shared_session:claude:s9',
  hostRunDir: 'defect-verify/BCVE-1/r1', runDirs: ['defect-verify/BCVE-1/r1', 'defect-verify/BCVE-2/r1'],
  usd: 6.5, tokens: 12000, model: 'claude-opus-5-5', startedAt: '2026-11-21T02:27:00.000Z', endedAt: '2026-11-21T03:00:00.000Z',
  from: 'run-cost:claude:s9:defect-verify/BCVE-1/r1', ...extra,
})

describe('buildSharedRecord', () => {
  it('builds a valid shared_session record that holds the unit cost once, elapsed 0', () => {
    const record = buildSharedRecord(unit())
    expect(validateTaskMetrics(record)).toEqual([])
    expect(record).toMatchObject({
      skill: 'defect-verify', task_id: 'shared_session:claude:s9', task_type: 'shared_session', run_id: 'r1', agent_verdict: null,
      model: 'claude-opus-5-5', harness_version: 'unknown', llm_cost_usd: 6.5, llm_cost_source: 'backfill', elapsed_seconds: 0,
      attempt: 1, recorded_at: '2026-11-21T03:00:00.000Z', evidence: [],
    })
    expect(record.attempts[0]).toMatchObject({ n: 1, kind: 'shared', elapsed_seconds: 0, llm_cost_usd: 6.5, cost_source: 'backfill', started_at: '2026-11-21T02:27:00.000Z' })
    expect(record.steps).toEqual([{ name: '(not recorded)', group: 'unrecorded', llm_cost_usd: 6.5, tokens: 12000, ai_seconds: null, wall_seconds: null, machine_seconds: null }])
    expect(record.context).toEqual({
      shared_runs: 'defect-verify/BCVE-1/r1;defect-verify/BCVE-2/r1', shared_run_count: 2, session_id: 's9', runtime: 'claude',
      part: 'g1', backfill_from: 'run-cost:claude:s9:defect-verify/BCVE-1/r1', backfill_source: 'shared',
    })
  })

  it('makes a Codex unit with no usd unavailable, keeping its tokens in the step', () => {
    const record = buildSharedRecord(unit({ runtime: 'codex', usd: null, tokens: 5000, model: null }))
    expect(validateTaskMetrics(record)).toEqual([])
    expect([record.llm_cost_usd, record.llm_cost_source, record.model, record.steps[0].tokens, record.steps[0].llm_cost_usd]).toEqual([null, 'unavailable', 'unknown', 5000, null])
  })

  it('validates for every shared unit of the real ledger rows', () => {
    const { shared } = chooseCosts({ runs: groupRuns(stampsOf(LEDGER_ROWS)), usage: indexUsageRows(LEDGER_ROWS) })
    expect(shared.length).toBe(6)
    expect(shared.flatMap((u) => validateTaskMetrics(buildSharedRecord(u)).map((e) => `${u.taskId}: ${e}`))).toEqual([])
  })
})
