// Pieces shared by the evidence bundles (SPEC-records-only T39): the task-metric records under a run folder,
// with their paths, and a receipt's session view with no transcript location.
import { describe, expect, it } from 'vitest'
import { receiptView, recordsUnder } from '../../lib/ui/evidenceParts.mjs'
import { attempt, tm } from '../metrics/taskMetricFixtures.mjs'

const RUN = 'qa-test-run/BCIN-1/runs/20261101-0900'
const at = (row, ref) => ({ ...row, model: 'claude-opus-5-5', source: { ...row.source, kind: 'taskmetrics', ref } })
const runRecord = at(tm('run', { skill: 'qa-test-run', type: 'test_run', runId: '20261101-0900', jiraKey: 'BCIN-1', attempts: [attempt(1, 'session', 99.13, 13061, 'finished')], costSource: 'backfill' }), `${RUN}/metrics/test_run_20261101-0900.json`)
const shared = at(tm('shared', { skill: 'qa-test-run', type: 'shared_session', runId: 'x', attempts: [attempt(1, 'shared', 6)], context: { shared_runs: `${RUN};qa-test-run/BCIN-1/runs/20261105-1000` } }),
  'qa-test-run/BCIN-1/runs/20261105-1000/metrics/shared_session_claude_s1.json')
const sibling = at(tm('web', { skill: 'qa-test-run', type: 'test_run', runId: '20261101-0900' }), 'qa-test-run/BCIN-1-web/runs/20261101-0900/metrics/t.json')
const ROWS = [runRecord, shared, sibling, { id: 'run-finding:x', lane: 'run-finding', source: { ref: `${RUN}/test-results.md` }, facts: {} }]

describe('recordsUnder', () => {
  it('the records in the folder and the shared_session records that list it, by path, each with its path, cost, its source and attempts', () => {
    expect(recordsUnder(ROWS, RUN)).toEqual([
      {
        rowId: runRecord.id, path: `${RUN}/metrics/test_run_20261101-0900.json`, skill: 'qa-test-run', taskType: 'test_run', runId: '20261101-0900',
        model: 'claude-opus-5-5', costUsd: 99.13, costSource: 'backfill', elapsedSeconds: 13061,
        attempts: [{ n: 1, kind: 'session', outcome: 'finished', model: 'm', elapsedSeconds: 13061, costUsd: 99.13, thinkingEffort: null }],
      },
      expect.objectContaining({ rowId: shared.id, path: 'qa-test-run/BCIN-1/runs/20261105-1000/metrics/shared_session_claude_s1.json', taskType: 'shared_session', costUsd: 6 }),
    ])
  })
  it('an attempt carries its thinking effort (SPEC-nft-tab-layout L5)', () => {
    const effort = at(tm('eff', { skill: 'qa-test-run', type: 'test_run', runId: '20261101-0900', attempts: [{ ...attempt(1, 'session', 1), thinking_effort: 'high/xhigh' }] }), `${RUN}/metrics/e.json`)
    expect(recordsUnder([effort], RUN)[0].attempts[0].thinkingEffort).toBe('high/xhigh')
  })
  it('a defect-verify batch record is under every run its batch_runs names (KEY/run under defect-verify/)', () => {
    const batch = at(tm('batch', { skill: 'defect-verify', type: 'verify_batch', runId: 'run-a', attempts: [attempt(1, 'batch', null)], context: { batch_runs: 'BCIN-1/run-a;BCIN-2/run-b' } }),
      'defect-verify/BCIN-1/run-a/metrics/verify_batch_s1.json')
    expect(recordsUnder([batch], 'defect-verify/BCIN-2/run-b').map((r) => r.rowId)).toEqual([batch.id])
    expect(recordsUnder([batch], 'defect-verify/BCIN-1/run-a').map((r) => r.rowId)).toEqual([batch.id])
    expect(recordsUnder([batch], 'defect-verify/BCIN-3/run-c')).toEqual([])
  })
  it('a sibling folder with the same prefix, a missing ref or no records give nothing', () => {
    expect(recordsUnder(ROWS, 'qa-test-run/BCIN-1/runs/20261101').map((r) => r.rowId)).toEqual([])
    expect(recordsUnder(ROWS, null)).toEqual([])
    expect(recordsUnder([], RUN)).toEqual([])
  })
})

describe('receiptView', () => {
  it('a receipt\'s session with its model and times, and no transcript location', () => {
    const view = receiptView('claude-opus-5-5')({ file: `${RUN}/receipts/session-claude-s1.json`, runtime: 'claude', sessionId: 's1', startedAt: null, endedAt: null })
    expect(view).toEqual({ file: `${RUN}/receipts/session-claude-s1.json`, runtime: 'claude', sessionId: 's1', model: 'claude-opus-5-5', costUsd: null, startedAt: null, endedAt: null })
    expect(view).not.toHaveProperty('transcript')
  })
  // T41: the session-usage rows are retired; a session's cost is not a record field, so it reads "not recorded" and
  // the run's records (recordsUnder) carry the cost. The model is the receipt's, else the run's (record) model.
  it('reads no ledger row: cost not recorded, model from the receipt or the run', () => {
    const receipt = { file: `${RUN}/receipts/session-claude-s1.json`, runtime: 'claude', sessionId: 's1' }
    expect(receiptView('claude-opus-5-5')(receipt)).toMatchObject({ model: 'claude-opus-5-5', costUsd: null, startedAt: null, endedAt: null })
    expect(receiptView(null)({ ...receipt, model: 'gpt-6-sol' })).toMatchObject({ model: 'gpt-6-sol', costUsd: null })
  })
})
