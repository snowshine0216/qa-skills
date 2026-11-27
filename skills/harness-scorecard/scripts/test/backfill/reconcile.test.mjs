// Reconciliation over the 56 real ledger rows (fake session ids, real usd): the per-skill reference is what the
// scorecard pays today (skillSessionRows split, on/after RECEIPTS_SINCE), and the chooser's ledger records match it.
import { describe, expect, it } from 'vitest'
import { chooseCosts } from '../../lib/backfill/choose.mjs'
import { reconcile, scorecardSkillSpend } from '../../lib/backfill/reconcile.mjs'
import { BACKFILL_SKILLS, groupRuns } from '../../lib/backfill/runs.mjs'
import { indexUsageRows } from '../../lib/backfill/usageIndex.mjs'
import { LEDGER_ROWS, stampsOf } from './fixtures/ledgerFixture.mjs'

const ROWS = LEDGER_ROWS.map((r) => ({ ...r, date: '2026-11-20' }))
const LEDGER_ONLY = chooseCosts({ runs: groupRuns(stampsOf(ROWS)), usage: indexUsageRows(ROWS) })
const costOf = (run) => (run.attempts.every((a) => a.usd !== null) ? run.attempts.reduce((a, b) => a + b.usd, 0) : null)

const ledgerItems = () => [
  ...LEDGER_ONLY.runs.map((run) => ({ skill: run.skill, runDir: run.runDir, kind: 'ledger', record: { llm_cost_usd: costOf(run) } })),
  ...LEDGER_ONLY.shared.map((u) => ({ skill: u.skill, runDir: u.hostRunDir, kind: 'shared', record: { llm_cost_usd: u.usd } })),
]

const PLAN_RUN = 'qa-test-plan/BCVE-11350'
const asTranscript = (items, delta) => items.map((item) => (item.runDir === PLAN_RUN
  ? { ...item, kind: 'transcript', record: { llm_cost_usd: item.record.llm_cost_usd + delta } } : item))
const bump = (items, runDir, delta) => items.map((item) => (item.runDir === runDir && item.kind === 'ledger'
  ? { ...item, record: { llm_cost_usd: item.record.llm_cost_usd + delta } } : item))

const run = (items) => reconcile({ skills: BACKFILL_SKILLS, rows: ROWS, items, ledgerOnly: LEDGER_ONLY })
const row = (result, skill) => result.skills.find((s) => s.skill === skill)

describe('scorecardSkillSpend', () => {
  it.each([
    ['qa-test-plan', 35.4192], ['qa-test-run', 370.2254], ['qa-wdio-author', 131.2089], ['qa-wdio-fix-jobs', 84.3786], ['defect-verify', 52.5570],
  ])('%s pays the ledger split %s (not the whole sessions)', (skill, usd) => {
    expect(scorecardSkillSpend(ROWS, skill)).toBeCloseTo(usd, 4)
  })

  it('leaves out sessions before RECEIPTS_SINCE', () => {
    expect(scorecardSkillSpend(LEDGER_ROWS.map((r) => ({ ...r, date: '2026-11-15' })), 'qa-test-run')).toBe(0)
  })
})

describe('reconcile', () => {
  it('passes the real-number ledger records with no check, and reports the excluded rest of session', () => {
    const result = run(ledgerItems())
    expect(result.checks).toEqual([])
    expect(row(result, 'qa-test-plan')).toMatchObject({ ledgerRecords: expect.closeTo(35.4192, 4), reference: expect.closeTo(35.4192, 4), restOfSession: expect.closeTo(14.5686, 4) })
    expect(row(result, 'qa-wdio-fix-jobs').restOfSession).toBeCloseTo(34.7870, 4)
    expect(row(result, 'defect-verify').restOfSession).toBeCloseTo(14.7083, 4)
  })

  it('aborts on a 2e-6 ledger difference', () => {
    const result = run(bump(ledgerItems(), 'qa-test-run/BCIN-6386/runs/20261117-1439', 2e-6))
    expect(result.checks).toEqual([expect.objectContaining({ level: 'abort', code: 'LEDGER_MISMATCH', skill: 'qa-test-run' })])
  })

  it('warns on a 0.005 transcript difference against the ledger split of those sessions', () => {
    const result = run(asTranscript(ledgerItems(), 0.005))
    expect(result.checks).toEqual([expect.objectContaining({ level: 'warn', code: 'TRANSCRIPT_DIFFERS', skill: 'qa-test-plan' })])
    expect(row(result, 'qa-test-plan')).toMatchObject({ transcriptDiff: expect.closeTo(0.005, 9), ledgerDiff: expect.closeTo(0, 9) })
  })

  it('aborts on a 0.02 transcript difference', () => {
    const result = run(asTranscript(ledgerItems(), 0.02))
    expect(result.checks).toEqual([expect.objectContaining({ level: 'abort', code: 'TRANSCRIPT_MISMATCH', skill: 'qa-test-plan' })])
  })

  it('puts transcript records with no ledger session in the records-only column, unchecked', () => {
    const extra = { skill: 'qa-test-plan', runDir: 'qa-test-plan/BCIN-10750', kind: 'transcript', record: { llm_cost_usd: 7.5 } }
    const result = run([...ledgerItems(), extra])
    expect(result.checks).toEqual([])
    expect(row(result, 'qa-test-plan').recordsOnly).toBe(7.5)
  })

  it('only reconciles the selected skills', () => {
    const result = reconcile({ skills: ['qa-test-run'], rows: ROWS, items: ledgerItems().filter((i) => i.skill === 'qa-test-run'), ledgerOnly: LEDGER_ONLY })
    expect(result.skills.map((s) => s.skill)).toEqual(['qa-test-run'])
    expect(result.checks).toEqual([])
  })
})
