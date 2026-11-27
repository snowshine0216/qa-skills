import { describe, expect, it } from 'vitest'
import { compareT0 } from '../../lib/backfill/t0.mjs'

const skillRow = (skill, ledgerRecords, transcriptRecords = 0, transcriptDiff = 0) => ({ skill, ledgerRecords, transcriptRecords, transcriptDiff, recordsOnly: 0 })

const ROWS = [
  skillRow('qa-test-plan', 23.7927, 11.6265), skillRow('qa-test-run', 370.2254), skillRow('qa-wdio-author', 131.2089),
  skillRow('qa-wdio-fix-jobs', 84.3786), skillRow('defect-verify', 52.557),
]

const status = (values) => ({
  results: [
    { metricId: 'cost.total:new-feature-test', state: 'ok', value: values.nft ?? 536.8535 },
    { metricId: 'cost.total:automation-fix', state: 'partial', reasons: ['COST_COVERAGE:3/4'], value: values.fix ?? 84.3786 },
    { metricId: 'cost.per-run:plan', state: 'partial', reasons: ['SOURCE_PARTIAL:qa-test-plan'], spendUsd: 23.7927 },
    { metricId: 'cost.per-run:verify', state: 'partial', reasons: [], spendUsd: 52.557 },
  ],
})

describe('compareT0', () => {
  it('passes when plan+run+author equals new-feature-test and fix-jobs equals automation-fix', () => {
    const result = compareT0({ status: status({}), skillRows: ROWS })
    expect(result.checks).toEqual([])
    expect(result.totals.map((t) => [t.metricId, t.state])).toEqual([['cost.total:new-feature-test', 'ok'], ['cost.total:automation-fix', 'ok']])
  })

  it('only warns when a T0 total differs beyond tolerance: the snapshot predates later ledger rows', () => {
    const result = compareT0({ status: status({ fix: 84.3 }), skillRows: ROWS })
    expect(result.checks).toEqual([expect.objectContaining({ level: 'warn', code: 'T0_DIFFERS', metricId: 'cost.total:automation-fix' })])
    expect(result.totals[1].state).toBe('differs')
  })

  it('lists the sessions whose ledger rows were written after the snapshot day', () => {
    const row = (id, writtenAt) => ({ id, lane: 'session-usage', writtenAt, facts: { runtime: 'claude', sessionId: id.split(':')[2] } })
    const rows = [row('session-usage:claude:c82', '2026-11-27T01:00:00Z'), row('session-usage:claude:old', '2026-11-26T23:00:00Z'), { ...row('run-cost:claude:c82:x', '2026-11-27T02:00:00Z'), lane: 'run-cost' }]
    const result = compareT0({ status: { ...status({}), asOf: '2026-11-26' }, skillRows: ROWS, rows })
    expect(result.laterSessions).toEqual(['claude:c82'])
    expect(result.asOf).toBe('2026-11-26')
  })

  it('allows only what the transcript differences already explain', () => {
    const rows = ROWS.map((r) => (r.skill === 'qa-test-plan' ? { ...r, transcriptRecords: 11.6315, transcriptDiff: 0.005 } : r))
    expect(compareT0({ status: status({}), skillRows: rows }).checks).toEqual([])
  })

  it('skips a hard total when not all its skills are selected', () => {
    const result = compareT0({ status: status({}), skillRows: ROWS.filter((r) => r.skill !== 'qa-test-run') })
    expect(result.totals[0]).toMatchObject({ state: 'skipped', note: 'not all of its skills are selected' })
    expect(result.checks).toEqual([])
  })

  it('shows the per-skill T0 figure with its state as a note, informational only', () => {
    const { columns } = compareT0({ status: status({}), skillRows: ROWS })
    expect(columns['qa-test-plan']).toEqual({ metricId: 'cost.per-run:plan', value: 23.7927, note: 'partial: SOURCE_PARTIAL:qa-test-plan' })
    expect(columns['qa-test-run']).toEqual({ metricId: 'cost.per-run:run', value: null, note: 'not in the T0 snapshot' })
  })
})
