import { describe, expect, it } from 'vitest'
import { renderMarkdown, summarize } from '../../lib/backfill/report.mjs'

const skillRow = {
  skill: 'qa-test-plan', reference: 35.4192, ledgerRecords: 23.7927, ledgerReference: 23.7927, ledgerDiff: 0,
  transcriptRecords: 11.6315, transcriptReference: 11.6265, transcriptDiff: 0.005, recordsOnly: 7.5, restOfSession: 14.5686, reportedMinusPriced: 0.2,
}
const plan = (runDir, kind, usd, status, extra = {}) => ({
  skill: 'qa-test-plan', runDir, kind, targetRunDir: runDir, target: `${runDir}/metrics/x.json`, status, record: { task_id: `plan_round:${runDir}:r1`, llm_cost_usd: usd }, ...extra,
})

const input = (overrides = {}) => ({
  mode: 'dry-run',
  chosen: {
    runs: [{ skill: 'qa-test-plan', runDir: 'qa-test-plan/A', source: 'session' }, { skill: 'qa-test-plan', runDir: 'qa-test-plan/B', source: 'transcript' }],
    shared: [{ skill: 'qa-test-plan', taskId: 'shared_session:claude:s1', hostRunDir: 'qa-test-plan/A', runDirs: ['qa-test-plan/A', 'qa-test-plan/C'], usd: 1.5 }],
  },
  plans: [plan('qa-test-plan/A', 'ledger', 23.7927, 'write'), plan('qa-test-plan/B', 'transcript', 11.6315, 'LIVE_RECORD')],
  problems: [{ skill: 'qa-test-plan', runDir: 'qa-test-plan/A', code: 'NOT_IN_SESSION_PARTS', detail: null }],
  reconciliation: { skills: [skillRow], checks: [{ level: 'warn', code: 'TRANSCRIPT_DIFFERS', skill: 'qa-test-plan', diff: 0.005 }] },
  t0: { columns: { 'qa-test-plan': { metricId: 'cost.per-run:plan', value: 23.7927, note: 'partial' } }, totals: [], checks: [] },
  inventory: { quarantine: [{ ref: 'qa-test-plan/Z/receipts/session-x.json', reason: 'STAMP_INVALID', detail: 'TIME' }], unstamped: ['qa-test-plan/BCIN-1140'] },
  skills: ['qa-test-plan'], written: [],
  ...overrides,
})

describe('summarize', () => {
  it('collects the per-run rows, the abort state and the writes', () => {
    const result = summarize(input())
    expect(result.aborted).toBe(false)
    expect(result.runs.map((r) => [r.runDir, r.source, r.usd, r.records.map((x) => [x.taskId, x.target, x.status])])).toEqual([
      ['qa-test-plan/A', 'session', 23.7927, [['plan_round:qa-test-plan/A:r1', 'qa-test-plan/A/metrics/x.json', 'write']]],
      ['qa-test-plan/B', 'transcript', 11.6315, [['plan_round:qa-test-plan/B:r1', 'qa-test-plan/B/metrics/x.json', 'LIVE_RECORD']]],
    ])
    expect(result.runs[0].problems).toEqual(['NOT_IN_SESSION_PARTS'])
  })

  it('shows no usd for a run whose records are all unavailable', () => {
    const result = summarize(input({ plans: [plan('qa-test-plan/A', 'ledger', null, 'write')] }))
    expect(result.runs[0].usd).toBe(null)
  })

  it('is aborted by an abort check or a blocking problem', () => {
    expect(summarize(input({ reconciliation: { skills: [skillRow], checks: [{ level: 'abort', code: 'LEDGER_MISMATCH', skill: 'qa-test-plan', diff: 1 }] } })).aborted).toBe(true)
    expect(summarize(input({ problems: [{ skill: 'qa-test-plan', runDir: 'qa-test-plan/A', code: 'UNRECORDABLE', detail: 'x' }] })).aborted).toBe(true)
    expect(summarize(input({ t0: { columns: {}, totals: [], checks: [{ level: 'abort', code: 'T0_MISMATCH', metricId: 'm' }] } })).aborted).toBe(true)
  })
})

describe('renderMarkdown', () => {
  const md = renderMarkdown(summarize(input()))

  it('heads with the mode and the outcome', () => {
    expect(md).toMatch(/^# Task-metrics backfill — dry run \(nothing written\)/)
    expect(md).toContain('Outcome: ok')
  })

  it('has the per-skill table with reference, difference, excluded parts and T0', () => {
    expect(md).toContain('| Skill | Ledger records | Ledger reference | Ledger diff | Transcript records | Transcript reference | Transcript diff | Records only | Rest of session (excluded) | Reported − priced | T0 |')
    expect(md).toContain('| qa-test-plan | 23.7927 | 23.7927 | 0.000000 | 11.6315 | 11.6265 | 0.005000 | 7.5000 | 14.5686 | 0.2000 | 23.7927 (cost.per-run:plan, partial) |')
  })

  it('prints a transcript fallback with both amounts and its reason, and the sessions newer than T0', () => {
    const fallback = { level: 'warn', code: 'TRANSCRIPT_FALLBACK', skill: 'qa-test-plan', runDir: 'qa-test-plan/B', transcriptUsd: 6.2119, ledgerUsd: 6.3024, diff: -0.0905, reason: 'r' }
    const t0 = { columns: {}, totals: [], checks: [], asOf: '2026-11-26', laterSessions: ['claude:c82'] }
    const text = renderMarkdown(summarize(input({ fallbacks: [fallback], t0 })))
    expect(text).toContain('- warn TRANSCRIPT_FALLBACK qa-test-plan/B: transcript 6.2119, ledger 6.3024 → ledger source (r)')
    expect(text).toContain('T0 snapshot (asOf 2026-11-26) predates ledger rows of 1 session(s) written later: claude:c82')
  })

  it('prints the paths written before a failed write and the error', () => {
    const text = renderMarkdown({ ...summarize(input()), written: ['a/metrics/x.json'], writeError: 'k: invalid task metrics record: e', aborted: true })
    expect(text).toContain('Outcome: WRITE FAILED after 1 write(s): k: invalid task metrics record: e')
    expect(text).toContain('## Written\n\n- a/metrics/x.json')
  })

  it('has the checks, the per-run table, the shared units, problems and the unstamped note', () => {
    expect(md).toContain('- warn TRANSCRIPT_DIFFERS qa-test-plan: 0.005000')
    expect(md).toContain('| qa-test-plan | qa-test-plan/A | session | 23.7927 | plan_round:qa-test-plan/A:r1 → qa-test-plan/A/metrics/x.json | — | NOT_IN_SESSION_PARTS |')
    expect(md).toContain('| qa-test-plan | qa-test-plan/B | transcript | 11.6315 | — | plan_round:qa-test-plan/B:r1 (LIVE_RECORD) | — |')
    expect(md).toContain('| shared_session:claude:s1 | qa-test-plan | 1.5000 | qa-test-plan/A | qa-test-plan/A; qa-test-plan/C |')
    expect(md).toContain('Unstamped run folders (never costed, never touched): qa-test-plan/BCIN-1140')
    expect(md).toContain('qa-test-plan/Z/receipts/session-x.json: STAMP_INVALID TIME')
  })
})
