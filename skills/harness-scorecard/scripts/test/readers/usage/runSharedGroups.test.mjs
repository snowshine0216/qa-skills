// Shared usage per overlap group (SPEC-verify-areview-cost §4.8): runs linked by usage they share
// form one group, and each group keeps its own runs, tokens and USD, so two separate overlaps in one
// session stay apart. Pure.
import { describe, expect, it } from 'vitest'
import { buildRunCost } from '../../../lib/readers/usage/runCostCore.mjs'
import { RUN_COST_CONFIG } from '../../../lib/readers/usage/runCostConfig.mjs'
import { reconcileRunCost } from '../../../lib/readers/usage/runCostReconcile.mjs'
import { AR, FIX, RATES, V1, V2, entry, run, t, twoOverlaps } from './runCostFixtures.mjs'

const build = (over) => buildRunCost({
  runtime: 'claude', sessionId: 's1', main: [], subagents: [], runs: [], stepSources: {}, transcriptFound: true,
  config: RUN_COST_CONFIG, rates: RATES, now: t(600), readAt: t(600), reportedUsd: null, ...over,
})

describe('buildRunCost: two separate overlaps in one session', () => {
  const out = build(twoOverlaps())

  it('lists one shared group per overlap, each with its own runs and USD', () => {
    expect(out.session.shared.groups).toEqual([
      expect.objectContaining({ runs: [AR, FIX], usd: 2 }),
      expect.objectContaining({ runs: [V1, V2], usd: 1 }),
    ])
    expect(out.session.shared.groups.map((g) => g.tokens.input)).toEqual([2_000_000, 1_000_000])
  })
  it('keeps the session total of shared usage and its runs (the shape the UI reads), and still reconciles', () => {
    expect(out.session.shared).toMatchObject({ usd: 3, runs: [AR, FIX, V1, V2] })
    expect(reconcileRunCost(out).ok).toBe(true)
  })
  it('each group has a stable id from its runs', () => {
    expect(out.session.shared.groups.map((g) => g.id)).toEqual([`${AR} + ${FIX}`, `${V1} + ${V2}`])
  })
  it('a subagent naming two runs whose windows never overlap links them into one group', () => {
    const named = build({
      runs: [run(V1, 0, 30), run(V2, 100, 130)],
      subagents: [{ id: 'g', agentType: 'general-purpose', namedRuns: [V1, V2], firstTs: t(5), usage: [entry(5)] }],
      stepSources: { [V1]: { traceSteps: [] }, [V2]: { traceSteps: [] } },
    })
    expect(named.session.shared.groups).toEqual([expect.objectContaining({ runs: [V1, V2], usd: 1 })])
  })
  it('no shared usage → no groups', () => {
    expect(build({ runs: [run(V1, 0, 30)], main: [entry(5)], stepSources: { [V1]: { traceSteps: [] } } }).session.shared.groups).toEqual([])
  })
})

describe('buildRunCost: not-recorded usage per run', () => {
  it('lists each not-recorded run\'s own usage apart, with the session total kept', () => {
    const out = build({ runs: [run(V1, 0, 30), run(V2, 100, 130)], main: [entry(5), entry(105), entry(106)], stepSources: { [V1]: {}, [V2]: {} } })
    expect(out.session.notRecorded).toMatchObject({ usd: 3, runs: [V1, V2] })
    expect(out.session.notRecorded.byRun.map((p) => [p.id, p.runs, p.usd])).toEqual([[V1, [V1], 1], [V2, [V2], 2]])
  })
})
