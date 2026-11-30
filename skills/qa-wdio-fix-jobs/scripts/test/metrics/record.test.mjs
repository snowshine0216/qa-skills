// buildWdioFixRecords: one qa-task-metrics/v1 wdio_fix_run record per round (SPEC-fixjobs-metrics).
import { describe, expect, it } from 'vitest'
import { costRow } from '../../../../../lib/run-trace/usage/usageCost.mjs'
import { LLM_RATE_AUTHORITY } from '../../../../../lib/run-trace/metrics/rateAuthority.mjs'
import { BETWEEN_STEPS } from '../../../../../lib/task-metrics/ownCost.mjs'
import { SUM_TOLERANCE } from '../../../../../lib/task-metrics/schema.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { buildWdioFixRecords } from '../../lib/metrics/record.mjs'
import {
  DIGEST_1, DIGEST_2, DRAFT_PLAN, FOLDER, T, base, entry, interval, planWith, prEvent, session, short, stage, verb,
} from './fixtures.mjs'

const usd = (entries) => costRow(entries, LLM_RATE_AUTHORITY).usd
const total = (records) => records.reduce((s, r) => s + r.llm_cost_usd, 0)
const stepSum = (record) => record.steps.reduce((s, step) => s + step.llm_cost_usd, 0)
const stepNames = (record) => record.steps.map((s) => [s.name, s.group, s.status ?? null])
const expectValid = (records) => records.forEach((r) => expect(validateTaskMetrics(r)).toEqual([]))

describe('draft only: the plan is written, no approval yet', () => {
  const main = [entry('09:40:00', 4000, 300), entry('09:55:00', 1000, 50)]
  const records = buildWdioFixRecords({
    ...base, plan: DRAFT_PLAN, sessions: [session('s1', '09:30:00', '09:58:00', main)],
    traceRecords: [stage('09:50:00', 'plan-review', 'open')],
  })

  it('is one valid in-progress draft record', () => {
    expect(records).toHaveLength(1)
    expectValid(records)
    expect(records[0]).toMatchObject({
      schema: 'qa-task-metrics/v1', skill: 'qa-wdio-fix-jobs', task_type: 'wdio_fix_run',
      task_id: `wdio_fix:${FOLDER}:draft`, run_id: FOLDER, round_id: `${FOLDER}@draft`, agent_verdict: 'in-progress',
      llm_cost_source: 'transcript', model: 'claude-opus-5-5', build_id: null, harness_version: '0.2.0',
    })
  })

  it('puts the halt in an open plan-review gate step and the rest in (between steps)', () => {
    const [record] = records
    expect(stepNames(record)).toEqual([['plan-review', 'gate', 'open'], [BETWEEN_STEPS, 'unrecorded', null]])
    expect(record.llm_cost_usd).toBeCloseTo(usd(main), 12)
    expect(Math.abs(stepSum(record) - record.llm_cost_usd)).toBeLessThan(SUM_TOLERANCE)
    expect(record.context).toMatchObject({ gate_wall_seconds: 0, pr_count: 0, jobs: null, failed_tc_count: null, build: null, session_count: 1, plan_digest: null, pr_urls: null })
  })
})

// One session covers the draft (diagnosis, plan, halt) and the approved work up to the PR.
const s1Main = [
  entry('09:40:00', 4000, 300), entry('09:55:00', 1000, 50), entry('10:00:00', 500),
  entry('10:05:00', 3000, 400), entry('10:12:00', 2000, 100), entry('10:29:00', 1500, 200), entry('10:37:00', 800, 20),
]
const approvedTrace = [
  ...verb('09:50:00', '10:00:00', 'plan-review'), ...verb('10:10:00', '10:15:00', 'validate'),
  ...verb('10:20:00', '10:21:00', 'scan'), ...verb('10:28:00', '10:31:00', 'pr-body'), ...verb('10:35:00', '10:36:00', 'record-pr'),
]

describe('one approved round with a PR', () => {
  const records = buildWdioFixRecords({
    ...base, plan: planWith(DIGEST_1, T('10:00:00')), sessions: [session('s1', '09:30:00', '10:40:00', s1Main)],
    traceRecords: approvedTrace, prEvents: [prEvent('10:35:30')],
    effort: [{ at: T('10:00:30'), activity: 'plan-approval', minutes: 3, round: `${FOLDER}@draft` }],
  })
  const [draft, round] = records

  it('is a draft record ending at the approval and one record for the digest, both valid', () => {
    expectValid(records)
    expect(records.map((r) => [r.task_id, r.round_id, r.agent_verdict])).toEqual([
      [`wdio_fix:${FOLDER}:draft`, `${FOLDER}@draft`, 'proposal-only'],
      [`wdio_fix:${FOLDER}:${short(DIGEST_1)}`, `${FOLDER}@${short(DIGEST_1)}`, 'pr-opened'],
    ])
  })

  it('splits the session at the approval: one attempt each, no entry counted twice', () => {
    expect(draft.attempts.map((a) => [a.started_at, a.ended_at, a.elapsed_seconds, a.outcome])).toEqual([[T('09:30:00'), T('10:00:00'), 1800, 'proposal-only']])
    expect(round.attempts.map((a) => [a.started_at, a.ended_at, a.elapsed_seconds, a.outcome])).toEqual([[T('10:00:00'), T('10:40:00'), 2400, 'pr-opened']])
    expect(draft.llm_cost_usd).toBeCloseTo(usd(s1Main.slice(0, 3)), 12)
    expect(total(records)).toBeCloseTo(usd(s1Main), 12)
  })

  it('has the trace stages, (between steps) for the editing work, and the gate in the draft', () => {
    expect(stepNames(draft)).toEqual([['plan-review', 'gate', 'ok'], [BETWEEN_STEPS, 'unrecorded', null]])
    expect(stepNames(round)).toEqual([
      ['validate', 'agent', 'ok'], ['scan', 'agent', 'ok'], ['pr-body', 'agent', 'ok'], ['record-pr', 'agent', 'ok'], [BETWEEN_STEPS, 'unrecorded', null],
    ])
    expect(round.steps.find((s) => s.name === BETWEEN_STEPS).llm_cost_usd).toBeCloseTo(usd([s1Main[3], s1Main[6]]), 12)
    records.forEach((r) => expect(Math.abs(stepSum(r) - r.llm_cost_usd)).toBeLessThan(SUM_TOLERANCE))
  })

  it('carries the PR facts, the gate clock, the digest and the reported minutes', () => {
    expect(round.context).toMatchObject({
      jobs: FOLDER, failed_tc_count: 2, build: '409', pr_count: 1, session_count: 1, gate_wall_seconds: null,
      plan_digest: DIGEST_1, approved_at: T('10:00:00'), pr_urls: 'https://github.com/mstr-kiai/web-dossier/pull/25302',
    })
    expect(round.build_id).toBe('409')
    expect(draft.context).toMatchObject({ gate_wall_seconds: 600, pr_count: 0, human_minutes_plan_approval: 3 })
    expect(draft.human_intervention_minutes).toBe(3)
    expect(round.human_intervention_minutes).toBe(0)
  })
})

describe('two digests: an assertion change re-approved the plan', () => {
  const s2Main = [entry('10:55:00', 1200, 100), entry('11:02:00', 2500, 300), entry('11:21:00', 700, 30)]
  const trace = [
    ...verb('09:50:00', '10:00:00', 'plan-review'), ...verb('10:10:00', '10:15:00', 'validate', 'fail'),
    ...verb('10:52:00', '11:00:00', 'plan-review'), ...verb('11:05:00', '11:06:00', 'validate'),
    ...verb('11:10:00', '11:11:00', 'pr-body'), ...verb('11:20:00', '11:20:30', 'record-pr'),
  ]
  const records = buildWdioFixRecords({
    ...base, plan: planWith(DIGEST_2, T('11:00:00')), priorApprovals: [{ digest: DIGEST_1, approvedAt: T('10:00:00') }],
    sessions: [session('s1', '09:30:00', '10:40:00', s1Main.slice(0, 5)), session('s2', '10:50:00', '11:30:00', s2Main)],
    traceRecords: trace, prEvents: [prEvent('11:20:10')],
    effort: [{ at: T('11:00:20'), activity: 'assertion-approval', minutes: 2, round: null }],
  })
  const [, first, second] = records

  it('is draft, the first digest (superseded) and the second digest (PR), all valid', () => {
    expectValid(records)
    expect(records.map((r) => [r.round_id, r.agent_verdict])).toEqual([
      [`${FOLDER}@draft`, 'proposal-only'], [`${FOLDER}@${short(DIGEST_1)}`, 'proposal-only'], [`${FOLDER}@${short(DIGEST_2)}`, 'pr-opened'],
    ])
  })

  it('splits the second session at the second approval; the costs add up to the sessions once', () => {
    expect(first.attempts.map((a) => [a.started_at, a.ended_at])).toEqual([[T('10:00:00'), T('10:40:00')], [T('10:50:00'), T('11:00:00')]])
    expect(second.attempts.map((a) => [a.started_at, a.ended_at])).toEqual([[T('11:00:00'), T('11:30:00')]])
    expect(total(records)).toBeCloseTo(usd([...s1Main.slice(0, 5), ...s2Main]), 12)
  })

  it('gives the first digest its failed validate and the re-approval wait', () => {
    expect(stepNames(first)).toEqual([['validate', 'agent', 'failed'], ['plan-review', 'gate', 'ok'], [BETWEEN_STEPS, 'unrecorded', null]])
    expect(first.context).toMatchObject({ gate_wall_seconds: 480, pr_count: 0, plan_digest: DIGEST_1 })
    expect(second.context).toMatchObject({ pr_count: 1, plan_digest: DIGEST_2, human_minutes_assertion_approval: 2 })
    expect(second.human_intervention_minutes).toBe(2)
  })
})

describe('a failed last round, and a round with no session', () => {
  it('is failed when the last stage of the last round failed', () => {
    const records = buildWdioFixRecords({
      ...base, plan: planWith(DIGEST_1, T('10:00:00')), sessions: [session('s1', '10:01:00', '10:20:00', [entry('10:12:00', 100)])],
      traceRecords: verb('10:10:00', '10:15:00', 'validate', 'fail'),
    })
    expectValid(records)
    expect(records.map((r) => r.agent_verdict)).toEqual(['failed'])
  })

  it('is an unavailable unstamped attempt when no stamped session overlaps the approved round', () => {
    const [record] = buildWdioFixRecords({ ...base, plan: planWith(DIGEST_1, T('10:00:00')), sessions: [] })
    expectValid([record])
    expect(record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null, agent_verdict: 'in-progress' })
    expect(record.attempts).toEqual([expect.objectContaining({ kind: 'unstamped', started_at: T('10:00:00'), ended_at: T('12:00:00'), llm_cost_usd: null })])
  })
})

describe('a Codex session', () => {
  const codexMain = [entry('10:05:00', 3000, 200, 'gpt-5.6-sol'), entry('10:12:00', 1000, 50, 'gpt-5.6-sol')]
  const input = { ...base, plan: planWith(DIGEST_1, T('10:00:00')), traceRecords: verb('10:10:00', '10:15:00', 'validate') }
  const withEffort = (s, effort) => ({ ...s, usage: { ...s.usage, thinkingEffort: effort } })

  it('is priced from its own rollout like a Claude session, with its model and effort on the attempt and steps', () => {
    const [record] = buildWdioFixRecords({ ...input, sessions: [withEffort(session('c1', '10:01:00', '10:20:00', codexMain, 'codex'), 'high')] })
    expectValid([record])
    expect(record).toMatchObject({ llm_cost_source: 'transcript', model: 'gpt-5.6-sol' })
    expect(record.llm_cost_usd).toBeGreaterThan(0)
    expect(record.attempts).toEqual([expect.objectContaining({ model: 'gpt-5.6-sol', thinking_effort: 'high', cost_source: 'transcript' })])
    expect(record.steps.map((s) => [s.name, s.tokens])).toEqual([['validate', 1050], [BETWEEN_STEPS, 3200]])
    expect(record.steps.every((s) => typeof s.llm_cost_usd === 'number')).toBe(true)
    expect(record.steps.map((s) => [s.name, s.model, s.effort])).toEqual([['validate', 'gpt-5.6-sol', 'high'], [BETWEEN_STEPS, 'gpt-5.6-sol', 'high']])
  })

  it('names the session model on an attempt whose window used no tokens', () => {
    const idle = { ...session('c1', '10:01:00', '10:20:00', [], 'codex'), usage: { main: [], active: [], subagents: [], sessionModel: 'gpt-6.2-sol', thinkingEffort: 'high' } }
    const [record] = buildWdioFixRecords({ ...input, sessions: [idle] })
    expect(record.attempts[0]).toMatchObject({ model: 'gpt-6.2-sol', thinking_effort: 'high' })
    expect(record.model).toBe('gpt-6.2-sol')
  })

  it('stays unavailable when the model has no rate, never $0', () => {
    const unknown = codexMain.map((e) => ({ ...e, model: 'gpt-unpriced' }))
    const [record] = buildWdioFixRecords({ ...input, sessions: [session('c1', '10:01:00', '10:20:00', unknown, 'codex')] })
    expectValid([record])
    expect(record).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null })
  })

  it('leaves tokens unknown when no rollout was found', () => {
    const [record] = buildWdioFixRecords({ ...input, sessions: [session('c1', '10:01:00', '10:20:00', null, 'codex')] })
    expectValid([record])
    expect(record.steps.map((s) => [s.name, s.tokens, s.llm_cost_usd])).toEqual([['validate', null, null]])
  })
})

describe('a --case folder', () => {
  it('produces no record', () => {
    const runDir = '/repo/output/automation-review/2026-11-26-1/handoff/fix/library-home-tc00001'
    expect(buildWdioFixRecords({
      ...base, runDir, plan: planWith(DIGEST_1, T('10:00:00')), sessions: [session('s1', '09:30:00', '10:40:00', s1Main)],
      traceRecords: approvedTrace,
    })).toEqual([])
  })
})

describe('an empty folder', () => {
  it('produces no record when nothing was observed and nothing approved', () => {
    expect(buildWdioFixRecords({ ...base, plan: null, sessions: [] })).toEqual([])
  })
})

describe('a dispatched subagent marked WDIO_FIX_STAGE=<stage>', () => {
  it('prices its usage on that stage, not on (between steps)', () => {
    const input = { ...base, plan: planWith(DIGEST_1, T('10:00:00')), traceRecords: verb('10:10:00', '10:15:00', 'validate') }
    const sub = { task: 'WDIO_FIX_STAGE=diagnose\nRUN_DIR=/x', usage: [entry('10:20:00', 4000, 300)], active: [interval('10:20:00', 5000)] }
    const s = session('c1', '10:01:00', '10:30:00', [entry('10:12:00', 1000, 50)])
    const [record] = buildWdioFixRecords({ ...input, sessions: [{ ...s, usage: { ...s.usage, subagents: [sub] } }] })
    expectValid([record])
    expect(record.steps.map((st) => [st.name, st.tokens])).toEqual([['validate', 1050], ['diagnose', 4300]])
    expect(record.steps.find((st) => st.name === 'diagnose')).toMatchObject({ group: 'subagent' })
  })
})
