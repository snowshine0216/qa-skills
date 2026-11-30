import { describe, expect, it } from 'vitest'
import { failureTriageRecord } from '../../lib/metrics/build.mjs'
import { attemptOf } from '../../lib/metrics/common.mjs'
import { runAttempts } from '../../lib/metrics/triage.mjs'
import { resolved, unresolved } from '../../../../../lib/qa-review/index.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { CASES, ROUND, RUN_ID } from './fixtures.mjs'

const NOW = new Date('2026-11-26T08:00:00Z')
const common = { run: { runId: RUN_ID }, round: { pipeline: 'grid', version: '11.6.1200.0167', roundId: ROUND }, harnessVersion: '2.0.0', parentBuild: 'Multi#252' }
const record = (kase) => failureTriageRecord({ common, kase, attempts: [attemptOf({ kind: 'rule', startedAt: '2026-11-26T04:01:00Z', endedAt: '2026-11-26T04:01:01Z', outcome: 'ENV', elapsed: 0, cost: 0 })], evidence: [], now: NOW })

describe('failureTriageRecord context.tc_name', () => {
  it('records the resolved TC title as tc_name', () => {
    const out = record({ ...CASES[0], title: resolved('TC1_01 - Border format on consumption mode', 'console:L4') })
    expect(out.context.tc_name).toBe('TC1_01 - Border format on consumption mode')
    expect(validateTaskMetrics(out)).toEqual([])
  })

  it('leaves tc_name out when the title is unresolved or absent', () => {
    expect(record({ ...CASES[0], title: unresolved('no title') }).context).not.toHaveProperty('tc_name')
    expect(record(CASES[0]).context).not.toHaveProperty('tc_name')
  })

  it('collapses whitespace and caps the name at 200 characters', () => {
    const out = record({ ...CASES[0], title: resolved(`a \n b${'x'.repeat(300)}`, 'console:L4') })
    expect(out.context.tc_name.startsWith('a b')).toBe(true)
    expect(out.context.tc_name).toHaveLength(200)
  })
})

describe('runAttempts: an attempt that runs no LLM says so', () => {
  it('a rule decision and a not-judged case record model no-llm at cost 0', () => {
    const run = { phases: [{ name: 'rules', startedAt: '2026-11-26T04:01:00Z', endedAt: '2026-11-26T04:01:01Z' }] }
    expect(runAttempts({ kase: CASES[0], run, dispatches: [] })[0]).toMatchObject({ kind: 'rule', model: 'no-llm', llm_cost_usd: 0 })
    const undecided = { ...CASES[0], decision: { class: 'NOT ASSESSED', decidedBy: null } }
    expect(runAttempts({ kase: undecided, run, dispatches: [] })[0]).toMatchObject({ kind: 'not-judged', model: 'no-llm' })
  })
})
