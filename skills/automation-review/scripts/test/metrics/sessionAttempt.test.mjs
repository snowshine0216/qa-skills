import { describe, expect, it } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { failureTriageRecord, reviewRunRecord, scriptFixRecord } from '../../lib/metrics/build.mjs'
import { attemptOf } from '../../lib/metrics/common.mjs'
import { appendSessionAttempt, applySession, sessionTaskTypeOf } from '../../lib/metrics/sessionAttempt.mjs'
import { sessionJsonCost } from '../../lib/metrics/sessionJson.mjs'
import { CASES, ROUND, RUN_ID } from './fixtures.mjs'
import { FIXTURE_TOKEN_TOTAL, sessionJson } from './sessionFixtures.mjs'

const NOW = new Date('2026-11-26T08:00:00Z')
const LATER = '2026-11-27T01:00:00Z'
const START = '2026-11-26T03:59:58Z'
const common = { run: { runId: RUN_ID }, round: { pipeline: 'grid', version: '11.6.1200.0167', roundId: ROUND }, harnessVersion: '2.0.0', parentBuild: 'Multi#252' }
const TC3 = CASES[2]
const at = (kind, startedAt, endedAt, cost, outcome = 'ok') => attemptOf({ kind, startedAt, endedAt, outcome, elapsed: 60, cost, model: 'claude-opus-5-5' })

const reviewRun = (extra = {}) => ({ ...reviewRunRecord({ common, cases: CASES, attempts: [at('review', '2026-11-26T04:00:00Z', '2026-11-26T04:06:01Z', 1.5, 'handed-off')], evidence: ['run.json'], now: NOW }), ...extra })
const triage = () => failureTriageRecord({
  common, kase: TC3, now: NOW, evidence: [],
  attempts: [at('judge', '2026-11-26T04:02:00Z', '2026-11-26T04:04:00Z', 0.4, 'POSSIBLE PROD'), at('hand', '2026-11-26T05:00:00Z', '2026-11-26T05:30:00Z', 0.3, 'FAIL PRODUCT')],
})
const ruleTriage = () => failureTriageRecord({ common, kase: CASES[0], now: NOW, evidence: [], attempts: [attemptOf({ kind: 'rule', startedAt: '2026-11-26T04:01:00Z', endedAt: '2026-11-26T04:01:01Z', outcome: 'ENV', elapsed: 0, cost: 0 })] })
const scriptFix = () => scriptFixRecord({ common, kase: TC3, status: 'draft-pr', now: NOW, evidence: [], attempts: [at('fix', '2026-11-26T06:00:00Z', '2026-11-26T06:20:00Z', 0.8, 'draft-pr')] })

const cost = (over) => sessionJsonCost(sessionJson(over))
const runStamp = (sessionId) => ({ schema: 1, skill: 'automation-review', runtime: 'claude', sessionId, startedAt: '2026-11-26T04:00:00Z', endedAt: '2026-11-26T04:06:01Z' })
const valid = (record) => expect(validateTaskMetrics(record)).toEqual([])
const append = (record, letter, over = {}) => appendSessionAttempt({ record, letter, cost: cost(over), startedAt: START, now: LATER })

describe('appendSessionAttempt: one reported attempt per letter', () => {
  it.each([
    ['A', reviewRun, 'scheduled-analyze', 1.5],
    ['B', triage, 'hand', 0.7],
    ['C', reviewRun, 'file', 1.5],
    ['D', scriptFix, 'fix', 0.8],
  ])('%s appends a %s attempt priced from total_cost_usd as reported', (letter, make, kind, before) => {
    const record = make()
    const out = append(record, letter)
    expect(out.status).toBe('added')
    const last = out.record.attempts.at(-1)
    expect(last).toEqual({
      kind, started_at: START, ended_at: '2026-11-26T04:03:37Z', outcome: 'ok', model: 'claude-opus-5-5',
      elapsed_seconds: 219.556, llm_cost_usd: 3.16, cost_source: 'reported', n: record.attempts.length + 1,
    })
    expect(out.record).toMatchObject({ attempt: record.attempts.length + 1, llm_cost_source: 'reported', model: 'claude-opus-5-5', recorded_at: LATER })
    expect(out.record.llm_cost_usd).toBeCloseTo(before + 3.16, 9)
    expect(out.record.context.reported_session_ids).toBe('sched-a-1')
    expect(record.attempts).toHaveLength(make().attempts.length)
    valid(out.record)
  })

  it('an is_error session is a reported attempt with outcome error', () => {
    const out = append(reviewRun(), 'C', { is_error: true })
    expect(out.record.attempts.at(-1)).toMatchObject({ outcome: 'error', llm_cost_usd: 3.16 })
    valid(out.record)
  })

  it('no total_cost_usd: the attempt cost is unknown, so the record is unavailable with every cost null', () => {
    const out = append(reviewRun(), 'C', { total_cost_usd: undefined })
    expect(out.record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null })
    expect(out.record.attempts.map((a) => a.llm_cost_usd)).toEqual([null, null])
    valid(out.record)
  })

  it('is idempotent: the same session_id twice adds one attempt', () => {
    const once = append(reviewRun(), 'C')
    const twice = append(once.record, 'C')
    expect(twice.status).toBe('unchanged')
    expect(twice.record).toEqual(once.record)
  })

  it('a second session keeps both ids', () => {
    const out = append(append(reviewRun(), 'C').record, 'C', { session_id: 'sched-c-2' })
    expect(out.record.context.reported_session_ids).toBe('sched-a-1,sched-c-2')
    expect(out.record.attempt).toBe(3)
  })

  it('a record with steps gains a step for the session, so the steps still sum to the record cost', () => {
    const step = { name: 'review', group: 'agent', llm_cost_usd: 1.5, tokens: null, ai_seconds: null, wall_seconds: 361, machine_seconds: null }
    const out = append(reviewRun({ steps: [step] }), 'C')
    expect(out.record.steps).toEqual([step, { name: 'file', group: 'agent', status: 'ok', llm_cost_usd: 3.16, tokens: FIXTURE_TOKEN_TOTAL, ai_seconds: 536.65, wall_seconds: 219.556, machine_seconds: null }])
    valid(out.record)
  })
})

describe('applySession: the run-wide step (target record + no double count)', () => {
  const run = () => [reviewRun(), triage(), ruleTriage(), scriptFix()]
  const apply = (records, letter, { over = {}, stamps = [], caseKey = null } = {}) => applySession({ records, letter, caseKey, cost: cost(over), startedAt: START, stamps, now: LATER })
  const byId = (changed, id) => changed.find((r) => r.task_id === id)

  it('picks the target per letter: A/C review_run, B the case triage, D the case script_fix (a caseId is accepted too)', () => {
    expect(apply(run(), 'A').taskId).toBe(`review_run:${ROUND}`)
    expect(apply(run(), 'B', { caseKey: TC3.caseKey }).taskId).toBe(TC3.caseKey)
    expect(apply(run(), 'D', { caseKey: TC3.caseId }).taskId).toBe(`script_fix:${TC3.caseKey}`)
    expect(apply([reviewRun()], 'D', { caseKey: TC3.caseKey })).toMatchObject({ status: 'no-record', changed: [] })
  })

  // Session B runs per run folder (scheduled.sh --run-dir), so the scheduler has no case to pass: B without a case
  // prices the run's review_run; B with a case keeps the case's failure_triage (T33, owner to confirm).
  it('B without a case appends a hand attempt to the run review_run; with a case it stays on the case triage', () => {
    expect(sessionTaskTypeOf('B', null)).toBe('review_run')
    expect(sessionTaskTypeOf('B', TC3.caseKey)).toBe('failure_triage')
    expect(sessionTaskTypeOf('D', TC3.caseKey)).toBe('script_fix')
    const out = apply(run(), 'B')
    expect(out).toMatchObject({ status: 'added', taskId: `review_run:${ROUND}` })
    const review = byId(out.changed, `review_run:${ROUND}`)
    expect(review.attempts.at(-1)).toMatchObject({ kind: 'hand', llm_cost_usd: 3.16, cost_source: 'reported' })
    valid(review)
  })

  it('a session that was also stamped is priced once: its transcript-priced attempts in every record go to 0, the reported one carries it', () => {
    const out = apply(run(), 'A', { stamps: [runStamp('sched-a-1'), runStamp('other')] })
    expect(out.status).toBe('added')
    const review = byId(out.changed, `review_run:${ROUND}`)
    expect(review.attempts[0]).toMatchObject({ kind: 'review', llm_cost_usd: 0, cost_source: 'reported' })
    expect(review.attempts[1]).toMatchObject({ kind: 'scheduled-analyze', llm_cost_usd: 3.16 })
    expect(review.llm_cost_usd).toBeCloseTo(3.16, 9)
    const judged = byId(out.changed, TC3.caseKey)
    expect(judged.attempts.map((a) => [a.kind, a.llm_cost_usd])).toEqual([['judge', 0], ['hand', 0.3]])
    expect(byId(out.changed, CASES[0].caseKey)).toBeUndefined()
    expect(byId(out.changed, `script_fix:${TC3.caseKey}`)).toBeUndefined()
    out.changed.forEach(valid)
  })

  it('a reported session with no stamp leaves the transcript attempts alone', () => {
    const out = apply(run(), 'C')
    expect(out.changed.map((r) => r.task_id)).toEqual([`review_run:${ROUND}`])
    expect(out.changed[0].attempts[0].llm_cost_usd).toBe(1.5)
  })

  it('no total_cost_usd but a transcript prices the session: the transcript is kept and nothing is appended', () => {
    const out = apply(run(), 'A', { over: { total_cost_usd: undefined }, stamps: [runStamp('sched-a-1')] })
    expect(out).toMatchObject({ status: 'transcript-kept', changed: [] })
  })

  it('is idempotent across the run: applying the result again changes nothing', () => {
    const records = run()
    const first = apply(records, 'A', { stamps: [runStamp('sched-a-1')] })
    const merged = records.map((r) => first.changed.find((c) => c.task_id === r.task_id) ?? r)
    expect(apply(merged, 'A', { stamps: [runStamp('sched-a-1')] })).toMatchObject({ status: 'unchanged', changed: [] })
  })

  it('a stepped record whose transcript part was moved to the reported attempt drops its steps (they could no longer sum)', () => {
    const step = { name: 'review', group: 'agent', llm_cost_usd: 1.5, tokens: null, ai_seconds: null, wall_seconds: 361, machine_seconds: null }
    const out = apply([reviewRun({ steps: [step] })], 'A', { stamps: [runStamp('sched-a-1')] })
    expect(out.changed[0].steps).toBeUndefined()
    valid(out.changed[0])
  })
})
