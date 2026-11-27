import { describe, it, expect } from 'vitest'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { assessmentRecords, splitPilotUsage } from '../../lib/pilot/pilotMetrics.mjs'

const T = (s) => `2026-11-25T${s}.000Z`
const OPUS = 'claude-opus-5-5'
const entry = (s, input) => ({ ts: T(s), model: OPUS, input, output: 10, cacheRead: 100, cacheCreation: 0, cacheCreation5m: 0, cacheCreation1h: 0 })
const KEYS = ['A-1', 'B-2']
const main = [entry('10:02:00', 1000), entry('10:30:00', 2000)]
const subA = [entry('10:05:00', 3000), entry('10:08:00', 500)]
const subB = [entry('10:06:00', 4000)]
const stray = [entry('10:07:00', 6000)]
const both = [entry('10:09:00', 700)]
const SESSION = {
  runtime: 'claude', sessionId: 'sess-1', startedAt: T('10:00:00'), endedAt: T('10:40:00'),
  main: { measured: true, usage: main },
  subagents: [{ names: ['A-1'], usage: subA }, { names: ['B-2'], usage: subB }, { names: [], usage: stray }, { names: ['A-1', 'B-2'], usage: both }],
}
const ENTRIES = [
  { key: 'A-1', testable: true, category: null, reason: 'free text that must not be copied', evidence: ['x'] },
  { key: 'B-2', testable: false, category: 'fix-not-in-env', reason: 'secret-ish reason', evidence: ['y'] },
]
const usd = (...lists) => costSessionUsage({ main: lists.flat(), subagents: [] }).usd

describe('splitPilotUsage', () => {
  it('gives a key the subagents that name only it; main and every other subagent are the rest', () => {
    const split = splitPilotUsage({ session: SESSION, keys: KEYS })
    expect(split.byKey['A-1'].subagents.map((s) => s.usage)).toEqual([subA])
    expect(split.byKey['B-2'].subagents.map((s) => s.usage)).toEqual([subB])
    expect(split.rest.main).toEqual(main)
    expect(split.rest.subagents.map((s) => s.usage)).toEqual([stray, both])
  })
  it('an unmeasured session has a reason', () => {
    expect(splitPilotUsage({ session: { sessionId: 't', main: { measured: false, reason: 'codex session' }, subagents: [] }, keys: KEYS }))
      .toEqual({ reason: 'codex session' })
  })
})

const build = (session, over = {}) => assessmentRecords({
  session, entries: ENTRIES, pilotName: '20261125T1000Z-claude', harnessVersion: '3.2.0', recordedAt: T('10:41:00'),
  evidenceOf: (key) => ['assessments.json', 'summary.json', ...(key === 'A-1' ? ['assess/A-1.json'] : [])],
  batchEvidence: ['sample.json', 'summary.json'], ...over,
})

describe('assessmentRecords', () => {
  it('one valid defect_assessment record per key plus one valid verify_batch record; they sum to the session', () => {
    const { records, batch } = build(SESSION)
    expect(records).toHaveLength(2)
    for (const r of [...records, batch]) expect(validateTaskMetrics(r)).toEqual([])
    const [a, b] = records
    expect(a).toMatchObject({
      schema: 'qa-task-metrics/v1', skill: 'defect-verify', task_type: 'defect_assessment', task_id: 'defect_assessment:A-1',
      run_id: '20261125T1000Z-claude', round_id: '20261125T1000Z-claude', agent_verdict: 'testable', reference_verdict: null,
      harness_version: '3.2.0', product_area: 'rtt-pilot', build_id: null, platform_version: null, model: OPUS,
      evidence: ['assessments.json', 'summary.json', 'assess/A-1.json'], llm_cost_source: 'transcript',
      context: { jira_key: 'A-1', category: null, testable: 1 },
    })
    expect(a.attempts).toEqual([expect.objectContaining({ n: 1, kind: 'assess', outcome: 'testable', started_at: T('10:05:00'), ended_at: T('10:08:00'), elapsed_seconds: 180 })])
    expect(b).toMatchObject({ agent_verdict: 'fix-not-in-env', context: { jira_key: 'B-2', category: 'fix-not-in-env', testable: 0 } })
    expect(JSON.stringify(records)).not.toContain('free text')
    expect(a.llm_cost_usd).toBeCloseTo(usd(subA), 12)
    expect(b.llm_cost_usd).toBeCloseTo(usd(subB), 12)
    expect(batch).toMatchObject({ task_type: 'verify_batch', task_id: 'verify_batch:sess-1', run_id: '20261125T1000Z-claude', agent_verdict: null,
      evidence: ['sample.json', 'summary.json'], context: { batch_runs: 'A-1;B-2', batch_size: 2, session_id: 'sess-1' } })
    expect(batch.llm_cost_usd).toBeCloseTo(usd(main, stray, both), 12)
    expect(a.llm_cost_usd + b.llm_cost_usd + batch.llm_cost_usd).toBeCloseTo(usd(main, subA, subB, stray, both), 12)
  })
  it('every attempt carries the session thinking effort when known, and none when unknown (SPEC-nft-tab-layout L5)', () => {
    const known = build({ ...SESSION, thinkingEffort: 'high' })
    const attemptsOf = ({ records, batch }) => [...records, batch].flatMap((r) => r.attempts)
    expect(attemptsOf(known).map((a) => a.thinking_effort)).toEqual(['high', 'high', 'high'])
    for (const r of [...known.records, known.batch]) expect(validateTaskMetrics(r)).toEqual([])
    expect(attemptsOf(build(SESSION)).some((a) => 'thinking_effort' in a)).toBe(false)
  })
  it('a key no subagent names alone is measured at zero cost and zero time', () => {
    const { records } = build({ ...SESSION, subagents: [{ names: ['B-2'], usage: subB }] })
    expect(records[0]).toMatchObject({ llm_cost_usd: 0, elapsed_seconds: 0, llm_cost_source: 'transcript' })
    expect(validateTaskMetrics(records[0])).toEqual([])
  })
  it('an unmeasured session (Codex, no transcript) gives unavailable records with null costs', () => {
    const { records, batch } = build({ runtime: 'codex', sessionId: 'thread-1', startedAt: T('10:00:00'), endedAt: null, main: { measured: false, reason: 'codex' }, subagents: [] })
    for (const r of [...records, batch]) {
      expect(validateTaskMetrics(r)).toEqual([])
      expect(r).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null, model: 'unknown' })
    }
    expect(batch.task_id).toBe('verify_batch:thread-1')
  })
  it('with no session stamp the batch record is named after the pilot folder', () => {
    const { batch } = build({ runtime: 'unknown', sessionId: null, main: { measured: false, reason: 'no session stamp in receipts/' }, subagents: [] })
    expect(batch.task_id).toBe('verify_batch:20261125T1000Z-claude')
    expect(validateTaskMetrics(batch)).toEqual([])
  })
})
