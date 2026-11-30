// taskMetricRow: the qa-task-metrics/v1 fields a view needs reach the row facts (T21). Pure; real records.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { taskMetricRow } from '../../../lib/readers/taskmetrics/rows.mjs'
import { validateTaskMetrics } from '../../../../../../lib/task-metrics/validate.mjs'
import { buildDefectRecord } from '../../../../../defect-verify/scripts/lib/verify/taskMetrics.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const EVIDENCE = '../../../../../../docs/2026-11-26-pipeline-scope/evidence/metrics/'
const fixture = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(`${EVIDENCE}${name}`, import.meta.url)), 'utf8'))
const READ_AT = '2026-11-27T01:00:00.000Z'
const rowOf = (record) => taskMetricRow({ record, ref: 'x/metrics/r.json', hash: `sha256:${'0'.repeat(64)}`, readAt: READ_AT })

const leaksTimestamps = (record, row) => {
  const text = JSON.stringify(row)
  const stamps = record.attempts.flatMap((a) => [a.started_at, a.ended_at])
  return text.includes('started_at') || text.includes('ended_at') || stamps.some((s) => text.includes(s))
}

const T = (hhmmss) => `2026-11-21T${hhmmss}.000Z`
const defectRecord = () => buildDefectRecord({
  key: 'BCVE-7', runName: '20261121T1000Z-claude', verdict: 'FIXED', harnessVersion: '3.2.0',
  inclusion: { target: { env: 'tec-l-1', container: '11.6.1' } },
  windows: [{ startedAt: T('10:00:00'), endedAt: T('10:10:00') }],
  costs: [{ transcriptFound: true, usd: 0.5, models: { 'claude-opus-5-5': { tokens: { input: 10, output: 0, cacheRead: 0, cacheCreation: 0 }, usd: 0.5 } } }],
  evidence: ['trace.jsonl'], recordedAt: T('10:10:05'),
  steps: [
    { name: 'read-ticket', group: 'agent', phase: 'Jira read', status: 'ok', llm_cost_usd: 0.2, tokens: 4, ai_seconds: 3, wall_seconds: 5, machine_seconds: null },
    { name: 'approve-verdict', group: 'gate', phase: 'Verdict', status: 'ok', llm_cost_usd: 0.3, tokens: 6, ai_seconds: null, wall_seconds: 60, machine_seconds: null },
  ],
  facts: { cases_planned: 4, comment_id: null },
})

describe('taskMetricRow attempts keep thinking_effort (SPEC-nft-tab-layout L5)', () => {
  it('an attempt with thinking_effort keeps it; one without has no key', () => {
    const base = defectRecord()
    const record = { ...base, attempts: [{ ...base.attempts[0], thinking_effort: 'high/xhigh' }] }
    expect(validateTaskMetrics(record)).toEqual([])
    expect(rowOf(record).facts.attempts[0].thinking_effort).toBe('high/xhigh')
    expect('thinking_effort' in rowOf(base).facts.attempts[0]).toBe(false)
  })
})

describe('taskMetricRow facts (T21)', () => {
  it('plan_round: steps, harness version, jira key, gate wall, decision and the context copy', () => {
    const record = fixture('d-bcin-6386-formal-r1.json')
    expect(validateTaskMetrics(record)).toEqual([])
    const row = rowOf(record)
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row.facts).toMatchObject({
      skill: 'qa-test-plan', taskType: 'plan_round', roundId: 'BCIN-6386@plan-r1', humanMinutes: 1,
      harnessVersion: '0.2.0', jiraKey: 'BCIN-6386', gateWallSeconds: 53427, decision: null,
    })
    expect(row.facts.steps).toHaveLength(10)
    expect(row.facts.steps[3]).toEqual({
      name: 'model-run', group: 'tla', phase: null, status: 'ok', llm_cost_usd: 0.9513152, tokens: 2190157, ai_seconds: 196, wall_seconds: 194, machine_seconds: 37,
    })
    expect(row.facts.steps[9]).toEqual({
      name: '(between steps)', group: 'unrecorded', phase: null, status: null, llm_cost_usd: 0.4374518, tokens: 1713271, ai_seconds: 52, wall_seconds: null, machine_seconds: null,
    })
    expect(row.facts.context).toEqual(record.context)
    expect(row.facts.context).not.toBe(record.context)
    expect(leaksTimestamps(record, row)).toBe(false)
  })

  it('plan_round: decision is the reference verdict when the owner decided', () => {
    const record = fixture('d-bcin-6386-formal-r1.json')
    for (const verdict of ['approved', 'changes-requested', 'rejected']) {
      expect(rowOf({ ...record, reference_verdict: verdict }).facts.decision).toBe(verdict)
    }
  })

  it('plan_round: an owner-review --fail / --skip round keeps its decision failed / skipped (T27c); anything else is null', () => {
    const record = fixture('d-bcin-6386-formal-r1.json')
    expect(rowOf({ ...record, reference_verdict: 'failed' }).facts.decision).toBe('failed')
    expect(rowOf({ ...record, reference_verdict: 'skipped' }).facts.decision).toBe('skipped')
    expect(rowOf({ ...record, reference_verdict: 'whatever' }).facts.decision).toBeNull()
  })

  it('test_run: unknown step numbers stay null, decision is null, cases_* reachable through context', () => {
    const record = fixture('d-bcin-6386-run-20261118-0952.json')
    expect(validateTaskMetrics(record)).toEqual([])
    const row = rowOf(record)
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row.facts).toMatchObject({ taskType: 'test_run', harnessVersion: '0.2.0', jiraKey: 'BCIN-6386', gateWallSeconds: null, decision: null, costUsd: null })
    expect(row.facts.steps).toEqual([
      { name: 'coordinator', group: 'agent', phase: null, status: null, llm_cost_usd: null, tokens: null, ai_seconds: null, wall_seconds: 13244, machine_seconds: null },
    ])
    expect(row.facts.context).toMatchObject({ cases_pass: 15, cases_fail: 13, cases_total: 54, lane_count: 0 })
    expect(rowOf({ ...record, reference_verdict: 'approved' }).facts.decision).toBeNull()
    expect(leaksTimestamps(record, row)).toBe(false)
  })

  it('defect_verification: phased steps carried, defect key on jiraKey and context', () => {
    const record = defectRecord()
    expect(validateTaskMetrics(record)).toEqual([])
    const row = rowOf(record)
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row.facts).toMatchObject({ taskType: 'defect_verification', harnessVersion: '3.2.0', jiraKey: 'BCVE-7', gateWallSeconds: null, decision: null })
    expect(row.facts.steps).toEqual(record.steps)
    expect(row.facts.context).toEqual({ jira_key: 'BCVE-7', env: 'tec-l-1', cases_planned: 4, comment_id: null })
    expect(leaksTimestamps(record, row)).toBe(false)
  })

  // SPEC defect-verify-auto-mode A6, C2, C6: a step's optional model and thinking effort reach the row.
  it('a step keeps its optional model and effort; a step without them gains no key', () => {
    const record = defectRecord()
    const { model: _m, effort: _e, ...bareStep } = record.steps[1] // the reader adds no key a step lacks
    const steps = [{ ...record.steps[0], model: 'claude-opus-5-5', effort: 'high' }, bareStep]
    const row = rowOf({ ...record, steps, context: { ...record.context, mode: 'auto', effort: 'high' } })
    expect(row.facts.steps[0]).toMatchObject({ model: 'claude-opus-5-5', effort: 'high' })
    expect(Object.hasOwn(row.facts.steps[1], 'model')).toBe(false)
    expect(row.facts.context).toMatchObject({ mode: 'auto', effort: 'high' })
  })

  it('a record without steps or context has null steps, context, jiraKey and gateWallSeconds', () => {
    const { steps: _s, context: _c, ...bare } = defectRecord()
    const row = rowOf(bare)
    expect(row.facts).toMatchObject({ steps: null, context: null, jiraKey: null, gateWallSeconds: null })
  })
})

describe('taskMetricRow date: the run day, not the write day (T21 follow-up)', () => {
  const withAttempts = (record, stamps) => ({ ...record, attempts: record.attempts.map((a, i) => ({ ...a, started_at: stamps[i] })) })

  it('a record rewritten days later is dated by its earliest attempt start (Asia/Shanghai)', () => {
    const plan = fixture('d-bcin-6386-formal-r1.json')
    expect(plan.recorded_at.slice(0, 10)).toBe('2026-11-26')
    expect(rowOf(plan).date).toBe('2026-11-24')
    expect(rowOf(fixture('d-bcin-6386-run-20261118-0952.json')).date).toBe('2026-11-18')
  })

  it('takes the earliest start, not the first attempt, across a Shanghai midnight', () => {
    const record = withAttempts(fixture('d-bcin-6386-formal-r1.json'), ['2026-11-20T16:01:00.000Z', '2026-11-20T15:59:00.000Z'])
    expect(rowOf(record).date).toBe('2026-11-20')
  })

  it('skips an attempt start that does not parse', () => {
    const record = withAttempts(fixture('d-bcin-6386-formal-r1.json'), ['not-a-time', '2026-11-22T03:00:00.000Z'])
    expect(rowOf(record).date).toBe('2026-11-22')
  })

  it('falls back to recorded_at when no attempt start parses', () => {
    const record = withAttempts(fixture('d-bcin-6386-formal-r1.json'), [undefined, 'garbage'])
    expect(rowOf(record).date).toBe('2026-11-26')
    expect(rowOf({ ...record, attempts: [] }).date).toBe('2026-11-26')
  })

  it('the attempt timestamps still never leave the row', () => {
    const record = fixture('d-bcin-6386-formal-r1.json')
    expect(leaksTimestamps(record, rowOf(record))).toBe(false)
  })
})
