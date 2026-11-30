import { describe, it, expect } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { readFileSync } from 'node:fs'
import { attemptWindows, buildDefectRecord, harnessVersionOf, NO_ENV, NO_READY_ENV_REASON, outcomeOf, verdictOf } from '../../lib/verify/taskMetrics.mjs'

const T = (hhmmss) => `2026-11-21T${hhmmss}.000Z`
const cost = (usd, model = 'claude-opus-5-5', tokens = 10) => ({ transcriptFound: true, usd, models: { [model]: { tokens: { input: tokens, output: 0, cacheRead: 0, cacheCreation: 0 }, usd } } })
const base = (over = {}) => ({
  key: 'BCVE-1', runName: '20261121T1000Z-claude', verdict: 'FIXED', harnessVersion: '3.2.0',
  inclusion: { target: { env: 'tec-l-1', container: '11.6.1' } },
  windows: [{ startedAt: T('10:00:00'), endedAt: T('10:10:00') }], costs: [cost(0.5)],
  evidence: ['trace.jsonl'], recordedAt: T('10:10:05'), ...over,
})

describe('verdictOf', () => {
  it('maps apply verdicts and falls back to results.json', () => {
    expect(verdictOf({ apply: { verdict: 'pass' } })).toBe('FIXED')
    expect(verdictOf({ apply: { verdict: 'failed' } })).toBe('NOT_FIXED')
    expect(verdictOf({ apply: { verdict: 'blocked' } })).toBe('BLOCKED')
    expect(verdictOf({ apply: { verdict: 'not-testable' } })).toBe('NOT_TESTABLE')
    expect(verdictOf({ results: { verdict: 'not-testable' } })).toBe('NOT_TESTABLE')
    expect(verdictOf({ results: { verdict: 'failed' } })).toBe('NOT_FIXED')
    expect(verdictOf({})).toBeNull()
  })
})

describe('outcomeOf NO_ENV (SPEC defect-verify-verdicts V5)', () => {
  const noEnv = { nextAction: 'UNKNOWN', reason: NO_READY_ENV_REASON }
  it('a run with no verdict whose inclusion found no ready env is NO_ENV', () => {
    expect(NO_ENV).toBe('NO_ENV')
    expect(outcomeOf({ inclusion: noEnv })).toEqual({ verdict: 'NO_ENV', skipReason: 'NO_ENV' })
  })
  it('a verdict wins over no ready env', () => {
    expect(outcomeOf({ inclusion: noEnv, results: { verdict: 'blocked' } })).toEqual({ verdict: 'BLOCKED', skipReason: null })
  })
  it('any other UNKNOWN reason stays unrecorded', () => {
    expect(outcomeOf({ inclusion: { nextAction: 'UNKNOWN', reason: 'no linked PR' } })).toBeNull()
    expect(outcomeOf({ inclusion: { nextAction: 'VERIFY', reason: NO_READY_ENV_REASON } })).toBeNull()
  })
  it('the inclusion agent writes the exact reason and names the constant (both runtimes)', () => {
    for (const dir of ['.claude', '.github']) {
      const doc = readFileSync(new URL(`../../../../../${dir}/agents/defect-verify-inclusion.agent.md`, import.meta.url), 'utf8')
      expect(doc).toContain(`"reason":"${NO_READY_ENV_REASON}"`)
      expect(doc).toContain('NO_READY_ENV_REASON')
    }
  })
})

describe('harnessVersionOf', () => {
  it('reads version from frontmatter', () => {
    expect(harnessVersionOf('---\nname: x\nversion: 3.2.0\n---\nbody version: 9')).toBe('3.2.0')
    expect(harnessVersionOf('no frontmatter')).toBe('unknown')
  })
})

describe('attemptWindows', () => {
  it('one window without repeats, split at the later verify opens otherwise', () => {
    const w = { startedAt: T('10:00:00'), endedAt: T('10:10:00') }
    expect(attemptWindows({ ...w, verifyOpens: [T('10:02:00')] })).toEqual([w])
    expect(attemptWindows({ ...w, verifyOpens: [T('10:02:00'), T('10:06:00')] })).toEqual([
      { startedAt: T('10:00:00'), endedAt: T('10:06:00') },
      { startedAt: T('10:06:00'), endedAt: T('10:10:00') },
    ])
  })
})

describe('buildDefectRecord', () => {
  it('builds a valid record', () => {
    const r = buildDefectRecord(base())
    expect(validateTaskMetrics(r)).toEqual([])
    expect(r).toMatchObject({
      skill: 'defect-verify', task_id: 'BCVE-1', run_id: '20261121T1000Z-claude', task_type: 'defect_verification',
      model: 'claude-opus-5-5', agent_verdict: 'FIXED', reference_verdict: null, round_id: '20261121T1000Z-claude',
      attempt: 1, elapsed_seconds: 600, llm_cost_usd: 0.5, llm_cost_source: 'transcript', build_id: '11.6.1', platform_version: null,
      product_area: 'unknown', human_intervention_minutes: 0, context: { jira_key: 'BCVE-1', env: 'tec-l-1' },
      evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null },
    })
    expect(r.attempts[0]).toMatchObject({ kind: 'verify', outcome: 'FIXED', elapsed_seconds: 600 })
  })
  it('a run that used no tokens (a SKIPPED inclusion wait) names the session model, never unknown', () => {
    const idle = { transcriptFound: true, usd: 0, models: {} }
    const r = buildDefectRecord(base({ verdict: 'SKIPPED', costs: [idle], sessionModel: 'claude-opus-5-5', thinkingEffort: 'medium' }))
    expect(validateTaskMetrics(r)).toEqual([])
    expect(r.model).toBe('claude-opus-5-5')
    expect(r.attempts[0]).toMatchObject({ model: 'claude-opus-5-5', thinking_effort: 'medium', llm_cost_usd: 0 })
  })
  it('every step that spent money names the model and effort (session identity when its window had none)', () => {
    const steps = [
      { name: 'read-ticket', group: 'agent', llm_cost_usd: 0.2, tokens: 5, ai_seconds: 1, wall_seconds: 1, machine_seconds: null, model: null, effort: null },
      { name: 'approve-verdict', group: 'gate', llm_cost_usd: 0, tokens: 0, ai_seconds: 0, wall_seconds: 30, machine_seconds: null },
      { name: '(between steps)', group: 'unrecorded', llm_cost_usd: 0.3, tokens: 5, ai_seconds: 1, wall_seconds: null, machine_seconds: null },
    ]
    const r = buildDefectRecord(base({ steps, thinkingEffort: 'high' }))
    expect(validateTaskMetrics(r)).toEqual([])
    expect(r.steps.map((s) => [s.name, s.model ?? null, s.effort ?? null])).toEqual([
      ['read-ticket', 'claude-opus-5-5', 'high'], ['approve-verdict', null, null], ['(between steps)', 'claude-opus-5-5', 'high'],
    ])
  })
  it('sums several attempts', () => {
    const r = buildDefectRecord(base({
      windows: [{ startedAt: T('10:00:00'), endedAt: T('10:06:00') }, { startedAt: T('10:06:00'), endedAt: T('10:10:00') }],
      costs: [cost(0.25), cost(0.5)],
    }))
    expect(validateTaskMetrics(r)).toEqual([])
    expect(r.attempt).toBe(2)
    expect(r.llm_cost_usd).toBeCloseTo(0.75)
    expect(r.attempts.map((a) => a.outcome)).toEqual(['superseded', 'FIXED'])
  })
  it('carries steps and flat stage facts when priced', () => {
    const steps = [
      { name: 'read-ticket', group: 'agent', phase: 'Jira read', status: 'ok', llm_cost_usd: 0.2, tokens: 4, ai_seconds: 3, wall_seconds: 5, machine_seconds: null },
      { name: 'approve-verdict', group: 'gate', phase: 'Verdict', status: 'ok', llm_cost_usd: 0.3, tokens: 6, ai_seconds: null, wall_seconds: 60, machine_seconds: null },
    ]
    const r = buildDefectRecord(base({ steps, facts: { cases_planned: 4, comment_id: null } }))
    expect(validateTaskMetrics(r)).toEqual([])
    expect(r.steps).toEqual(steps.map((s) => ({ ...s, model: 'claude-opus-5-5' }))) // spending steps name the model (no effort known here)
    expect(r.context).toEqual({ jira_key: 'BCVE-1', env: 'tec-l-1', cases_planned: 4, comment_id: null })
  })
  it('keeps steps with null cost when the cost is unavailable, and the record validates', () => {
    const steps = [{ name: 'read-ticket', group: 'agent', llm_cost_usd: 0.5, tokens: null, ai_seconds: null, wall_seconds: 27, machine_seconds: null, phase: 'Jira read', status: 'ok' }]
    const r = buildDefectRecord(base({ steps, costs: [{ transcriptFound: false, reason: 'NO_TRANSCRIPT' }] }))
    expect(r.llm_cost_source).toBe('unavailable')
    expect(r.steps).toEqual([{ ...steps[0], llm_cost_usd: null }])
    expect(validateTaskMetrics(r)).toEqual([])
  })
  it('omits steps when there are none', () => {
    expect(buildDefectRecord(base({ steps: null }))).not.toHaveProperty('steps')
    expect(buildDefectRecord(base({ steps: [] }))).not.toHaveProperty('steps')
  })
  it('is unavailable when no transcript was found', () => {
    const r = buildDefectRecord(base({ costs: [{ transcriptFound: false, reason: 'NO_TRANSCRIPT' }] }))
    expect(validateTaskMetrics(r)).toEqual([])
    expect(r).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null, model: 'unknown' })
  })
})
