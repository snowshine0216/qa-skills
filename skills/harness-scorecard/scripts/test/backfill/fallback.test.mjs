// Transcript fallback (coordinator revision of decision 2): a transcript run more than TRANSCRIPT_ABORT_USD away from
// the ledger split of its own sessions is rebuilt from the ledger, as the chooser without transcripts picks it.
import { describe, expect, it } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { buildTestRunRecord } from '../../../../qa-test-run/scripts/lib/metrics/record.mjs'
import { assembleItems } from '../../lib/backfill/assemble.mjs'
import { chooseCosts } from '../../lib/backfill/choose.mjs'
import { fallbackChecks, transcriptFallbacks, withFallbacks } from '../../lib/backfill/fallback.mjs'
import { reconcile } from '../../lib/backfill/reconcile.mjs'
import { groupRuns } from '../../lib/backfill/runs.mjs'
import { indexUsageRows } from '../../lib/backfill/usageIndex.mjs'
import { rowsOfSessions, sid, stampsOf } from './fixtures/ledgerFixture.mjs'

// qa-test-plan/BCIN-6386-formal: two Claude sessions, each a traced run-cost row (1.7713 + 9.8552).
const FORMAL = 'qa-test-plan/BCIN-6386-formal'
const ROWS = rowsOfSessions(5, 14).map((r) => ({ ...r, date: '2026-11-24' }))
const INPUT = { runs: groupRuns(stampsOf(ROWS)), usage: indexUsageRows(ROWS) }
const CHOSEN = chooseCosts({ ...INPUT, transcripts: new Set([`claude:${sid(5)}`, `claude:${sid(14)}`]) })
const LEDGER_ONLY = chooseCosts(INPUT)
const LEDGER_USD = 1.7713364 + 9.8551712

const transcriptItem = (usd, runDir = FORMAL) => ({ skill: 'qa-test-plan', runDir, kind: 'transcript', targetRunDir: runDir, record: { task_id: `plan_round:${runDir}:r1`, llm_cost_usd: usd } })

describe('transcriptFallbacks', () => {
  it('falls back when the transcript total is more than 0.01 away from the ledger split', () => {
    expect(CHOSEN.runs[0].source).toBe('transcript')
    expect(transcriptFallbacks({ items: [transcriptItem(LEDGER_USD - 0.0905)], ledgerOnly: LEDGER_ONLY })).toEqual([{
      skill: 'qa-test-plan', runDir: FORMAL, transcriptUsd: expect.closeTo(LEDGER_USD - 0.0905, 9), ledgerUsd: expect.closeTo(LEDGER_USD, 9),
      reason: expect.stringMatching(/^transcript records differ from the ledger split by -0\.0905\d* \(> 0\.01\)$/),
    }])
  })

  it('keeps the transcript within 0.01, and an unpriced transcript record falls back', () => {
    expect(transcriptFallbacks({ items: [transcriptItem(LEDGER_USD + 0.005)], ledgerOnly: LEDGER_ONLY })).toEqual([])
    expect(transcriptFallbacks({ items: [transcriptItem(null)], ledgerOnly: LEDGER_ONLY }).map((f) => f.runDir)).toEqual([FORMAL])
  })

  it('keeps a transcript run with no ledger row as records only', () => {
    expect(transcriptFallbacks({ items: [transcriptItem(7.5, 'qa-test-plan/BCIN-10750')], ledgerOnly: LEDGER_ONLY })).toEqual([])
  })
})

describe('withFallbacks', () => {
  const fallbacks = transcriptFallbacks({ items: [transcriptItem(1)], ledgerOnly: LEDGER_ONLY })
  const chosen = withFallbacks(CHOSEN, LEDGER_ONLY, fallbacks)

  it('replaces the fallen run with the ledger-only chosen run (run-cost source, its steps)', () => {
    expect(chosen.runs).toEqual(LEDGER_ONLY.runs)
    expect(chosen.runs[0].source).toBe('run-cost')
    expect(CHOSEN.runs[0].source).toBe('transcript')
  })

  it('assembles a ledger record at the ledger split with the run-cost steps, and reconciles as ledger-derived', () => {
    const record = buildTestRunRecord({ runId: 'x', jiraKey: 'BCIN-6386', harnessVersion: 'unknown', recordedAt: '2026-11-25T00:00:00.000Z', effort: null, evidence: [], facts: { state: 'finished' }, sessions: [] })
    const built = new Map([[FORMAL, { records: [record], problems: [] }]])
    const { items, problems } = assembleItems({ chosen, ledgerOnly: LEDGER_ONLY, built })
    expect(problems).toEqual([])
    expect(items[0]).toMatchObject({ kind: 'ledger', record: { llm_cost_usd: expect.closeTo(LEDGER_USD, 9), llm_cost_source: 'backfill' } })
    expect(items[0].record.steps.length).toBeGreaterThan(1)
    expect(validateTaskMetrics(items[0].record)).toEqual([])
    const [row] = reconcile({ skills: ['qa-test-plan'], rows: ROWS, items, ledgerOnly: LEDGER_ONLY }).skills
    expect([row.ledgerDiff, row.transcriptRecords]).toEqual([expect.closeTo(0, 9), 0])
  })

  it('names each fallback in a warn check with both amounts', () => {
    expect(fallbackChecks(fallbacks)).toEqual([{ level: 'warn', code: 'TRANSCRIPT_FALLBACK', skill: 'qa-test-plan', runDir: FORMAL, transcriptUsd: 1, ledgerUsd: expect.closeTo(LEDGER_USD, 9), reason: fallbacks[0].reason, diff: expect.closeTo(1 - LEDGER_USD, 9) }])
  })
})
