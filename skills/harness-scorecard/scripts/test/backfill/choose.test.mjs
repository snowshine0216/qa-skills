import { describe, expect, it } from 'vitest'
import { chooseCosts } from '../../lib/backfill/choose.mjs'
import { groupRuns } from '../../lib/backfill/runs.mjs'
import { indexUsageRows } from '../../lib/backfill/usageIndex.mjs'
import { rowsOfSessions, sid, stampsOf } from './fixtures/ledgerFixture.mjs'

const choose = (rows, transcripts = new Set()) =>
  chooseCosts({ runs: groupRuns(stampsOf(rows)), usage: indexUsageRows(rows), transcripts })
const runOf = (result, runDir) => result.runs.find((r) => r.runDir === runDir)
const usdOf = (run) => run.attempts.map((a) => a.usd)
const editSummary = (rows, edit) => rows.map((r) => (r.lane === 'run-cost' ? { ...r, facts: { ...r.facts, session: edit(r.facts.session) } } : r))
const FORMAL = 'qa-test-plan/BCIN-6386-formal'

describe('chooseCosts: the five sources (real row shapes)', () => {
  it('1 transcript: every Claude session of the run has a transcript → transcript wins over its run-cost rows', () => {
    const result = choose(rowsOfSessions(5, 14), new Set([`claude:${sid(5)}`, `claude:${sid(14)}`]))
    const run = runOf(result, FORMAL)
    expect(run).toMatchObject({ source: 'transcript', steps: null, sharedTaskIds: [] })
    expect(run.attempts.map((a) => [a.sessionId, a.usd, a.from])).toEqual([[sid(5), null, null], [sid(14), null, null]])
  })

  it('1 transcript: only some sessions with a transcript → the whole folder goes to the ledger', () => {
    const run = runOf(choose(rowsOfSessions(5, 14), new Set([`claude:${sid(14)}`])), FORMAL)
    expect(run.source).toBe('run-cost')
  })

  it('2 run-cost: traced rows pay totals.usd per session, steps kept minus shared steps', () => {
    const rows = rowsOfSessions(5, 14).map((r) => (r.lane === 'run-cost' && r.facts.sessionId === sid(5)
      ? { ...r, facts: { ...r.facts, steps: [...r.facts.steps, { name: 'overlap', status: 'shared', usd: 9, tokens: null, aiMs: 1, wallMs: 1 }] } } : r))
    const run = runOf(choose(rows), FORMAL)
    expect(run.source).toBe('run-cost')
    expect(run.attempts.map((a) => [a.usd, a.from])).toEqual([
      [1.7713363999999998, `run-cost:claude:${sid(5)}:${FORMAL}`], [9.855171200000001, `run-cost:claude:${sid(14)}:${FORMAL}`],
    ])
    expect(run.steps[0]).toEqual({ name: 'sources', status: 'failed', usd: 1.7713363999999998, tokens: 2227084, aiMs: 251515, wallMs: 343364 })
    expect(run.steps.map((s) => s.status)).not.toContain('shared')
    expect(run.attempts[0]).toMatchObject({ model: 'claude-opus-5-5', tokens: 2227084, shared: null })
  })

  it('3 session: reconciled run-cost rows pay notRecorded.byRun; the rest of the session is excluded', () => {
    const result = choose(rowsOfSessions(3))
    const run = runOf(result, 'qa-test-plan/BCIN-6386')
    expect(run).toMatchObject({ source: 'session', steps: null })
    expect(run.attempts.map((a) => [a.usd, a.from])).toEqual([[2.3430448000000004, `run-cost:claude:${sid(3)}:qa-test-plan/BCIN-6386`]])
    expect(result.excluded).toEqual([
      { runtime: 'claude', sessionId: sid(3), kind: 'rest-of-session', usd: 5.712838400000001 },
      { runtime: 'claude', sessionId: sid(3), kind: 'reported-minus-priced', usd: expect.closeTo(0.3901502, 6) },
    ])
  })

  it('3 session: a measured byRun 0 stays 0', () => {
    const run = runOf(choose(rowsOfSessions(16)), 'qa-wdio-fix-jobs/ColorThemeDark_WDIO')
    expect([run.source, usdOf(run)]).toEqual(['session', [0]])
  })

  it('3 session: no run-cost row and a priced session paying one run → the whole costUsd from the session row', () => {
    const run = runOf(choose(rowsOfSessions(13)), 'qa-test-run/BCIN-6386/runs/20261117-1439')
    expect(run.attempts.map((a) => [a.usd, a.from])).toEqual([[99.12588029999984, `session-usage:claude:${sid(13)}`]])
    expect(run.source).toBe('session')
  })

  it('4 shared: a group of this skill → one shared_session unit; its runs get a usd-0 link attempt', () => {
    const result = choose(rowsOfSessions(21))
    const taskId = `shared_session:claude:${sid(21)}`
    expect(result.shared).toEqual([expect.objectContaining({
      skill: 'defect-verify', taskId, hostRunDir: 'defect-verify/BCED-8036/20261118T0604Z-claude', usd: 6.956180800000001,
      runDirs: ['defect-verify/BCED-8036/20261118T0604Z-claude', 'defect-verify/BCVE-11686/20261118T0604Z-claude'],
      from: `run-cost:claude:${sid(21)}:defect-verify/BCED-8036/20261118T0604Z-claude`,
    })])
    const run = runOf(result, 'defect-verify/BCVE-11686/20261118T0604Z-claude')
    expect(run).toMatchObject({ source: 'shared', sharedTaskIds: [taskId] })
    expect(run.attempts.map((a) => [a.usd, a.shared])).toEqual([[0, taskId]])
  })

  it('4 shared: a run with its own byRun part and a group keeps the byRun usd and links the unit', () => {
    const run = runOf(choose(rowsOfSessions(23)), 'qa-wdio-fix-jobs/ReportEditor-20261116')
    expect(run.source).toBe('shared')
    expect(run.attempts.map((a) => [a.usd, a.shared])).toEqual([[11.439905, `shared_session:claude:${sid(23)}`]])
  })

  it('4 shared: no run-cost row and a session paying two runs → one unit at the whole costUsd', () => {
    const result = choose(rowsOfSessions(17))
    expect(result.shared.map((u) => [u.skill, u.part, u.usd, u.hostRunDir, u.from])).toEqual([[
      'qa-wdio-author', 'session', 96.75733470000014, 'qa-wdio-author/BCVE-11350/runs/20261121T073710Z-364a3d9d', `session-usage:claude:${sid(17)}`,
    ]])
    expect(result.runs.flatMap(usdOf)).toEqual([0, 0])
  })

  it('4 shared: several groups in one session number their task ids', () => {
    const second = { id: 'x', runs: ['qa-wdio-fix-jobs/ReportEditor-20261116'], usd: 1, tokens: null }
    const rows = editSummary(rowsOfSessions(23), (s) => ({ ...s, shared: { groups: [...s.shared.groups, { ...second, runs: [...s.shared.groups[0].runs] }] } }))
    expect(choose(rows).shared.map((u) => u.taskId)).toEqual([`shared_session:claude:${sid(23)}:1`, `shared_session:claude:${sid(23)}:2`])
  })

  it('5 unavailable: a Codex tokens-only session paying one run keeps its tokens, usd null', () => {
    const run = runOf(choose(rowsOfSessions(1)), 'defect-verify/BCFR-6572/20261125T0240Z-codex')
    expect(run.source).toBe('unavailable')
    expect(run.attempts).toEqual([expect.objectContaining({ runtime: 'codex', usd: null, tokens: 4267082, model: 'gpt-6.2-sol', from: `session-usage:codex:${sid(1)}` })])
  })

  it('5 unavailable: a stamped session with no ledger row', () => {
    const result = chooseCosts({ runs: [{ skill: 'qa-test-plan', runDir: 'qa-test-plan/K', sessions: [{ runtime: 'claude', sessionId: 'none', startedAt: null, endedAt: null }] }], usage: indexUsageRows([]), transcripts: new Set() })
    expect(result.runs[0]).toMatchObject({ source: 'unavailable', attempts: [{ usd: null, tokens: null, from: null }] })
    expect(result.problems).toEqual([{ runDir: 'qa-test-plan/K', code: 'NO_LEDGER_ROW' }])
  })

  it('Codex multi-run: one unavailable shared unit keeps the tokens; its runs link it with usd null', () => {
    const result = choose(rowsOfSessions(2))
    expect(result.shared).toEqual([expect.objectContaining({ skill: 'qa-wdio-fix-jobs', usd: null, tokens: 289169359, runDirs: expect.any(Array) })])
    expect(result.runs.map((r) => [r.source, usdOf(r)[0], r.attempts[0].shared])).toEqual(
      Array(3).fill(['unavailable', null, `shared_session:codex:${sid(2)}`]))
  })
})

describe('chooseCosts: edge rules', () => {
  it('a session spanning two skills is excluded as cross-skill, never a unit', () => {
    const rows = rowsOfSessions(17).map((r) => ({ ...r, facts: { ...r.facts, runs: [r.facts.runs[0], { skill: 'qa-test-run', runDir: 'qa-test-run/BCVE-11350/runs/x' }] } }))
    const result = choose(rows)
    expect(result.shared).toEqual([])
    expect(result.excluded).toEqual([{ runtime: 'claude', sessionId: sid(17), kind: 'cross-skill', usd: 96.75733470000014 }])
    expect(result.runs.map((r) => r.source)).toEqual(['unavailable', 'unavailable'])
  })

  it('reconciled:false falls back to the whole session: one run → session, several runs → a shared unit', () => {
    const unreconciled = (s) => ({ ...s, reconciled: false })
    const single = runOf(choose(editSummary(rowsOfSessions(3), unreconciled)), 'qa-test-plan/BCIN-6386')
    expect([single.source, usdOf(single), single.attempts[0].from]).toEqual(['session', [8.446033400000001], `session-usage:claude:${sid(3)}`])
    const multi = choose(editSummary(rowsOfSessions(16), unreconciled))
    expect(multi.shared.map((u) => [u.part, u.usd])).toEqual([['session', 38.459311400000004]])
  })

  it('a retired row is still used', () => {
    const rows = rowsOfSessions(13).map((r) => ({ ...r, retired: true }))
    expect(usdOf(runOf(choose(rows), 'qa-test-run/BCIN-6386/runs/20261117-1439'))).toEqual([99.12588029999984])
  })

  it('does not mutate its inputs', () => {
    const rows = rowsOfSessions(21, 23)
    const before = JSON.stringify(rows)
    choose(rows)
    expect(JSON.stringify(rows)).toBe(before)
  })
})
