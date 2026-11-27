// One session's spend per function when its shared usage sits in separate overlap groups
// (SPEC-verify-areview-cost §3 rule 2, §4.8): a function pays a group only when every run in it is
// the function's, lists the groups it touches but does not wholly own, and no group is counted twice
// on the page. Real buildRunCost output in, real values out.
import { describe, expect, it } from 'vitest'
import { FUNCTIONS, functionById, runSkillsOf } from '../../lib/metrics/functions.mjs'
import { splitSession } from '../../lib/metrics/sessionSplit.mjs'
import { ownedRunSkills } from '../../lib/metrics/totals.mjs'
import { buildRunCost } from '../../lib/readers/usage/runCostCore.mjs'
import { RUN_COST_CONFIG } from '../../lib/readers/usage/runCostConfig.mjs'
import { AR, FIX, RATES, V1, V2, entry, run, t, twoOverlaps } from '../readers/usage/runCostFixtures.mjs'

const build = (over) => buildRunCost({
  runtime: 'claude', sessionId: 's1', main: [], subagents: [], runs: [], stepSources: {}, transcriptFound: true,
  config: RUN_COST_CONFIG, rates: RATES, now: t(600), readAt: t(600), reportedUsd: null, ...over,
})
const owned = ownedRunSkills()
const splitFor = (rows, id) => splitSession({ runRows: rows, own: runSkillsOf(functionById(id)), owned })

describe('splitSession: two overlap groups (V1+V2, AR+FIX)', () => {
  const out = build(twoOverlaps())
  const verify = splitFor(out.rows, 'defect-verify')
  const review = splitFor(out.rows, 'automation-review')
  const fix = splitFor(out.rows, 'automation-fix')

  it('Defect verify pays its own overlap ($1) on top of its two runs ($2 own lines)', () => {
    expect(verify.costUsd).toBe(3)
    expect(verify.paidParts).toEqual([expect.objectContaining({ id: `${V1} + ${V2}`, usd: 1 })])
  })
  it('a function lists only the groups it touches, not the other overlap', () => {
    expect(verify.across).toEqual({ listed: false, costUsd: 0, parts: [] })
    expect(review.across).toEqual({ listed: true, costUsd: 2, parts: [expect.objectContaining({ id: `${AR} + ${FIX}`, usd: 2 })] })
    expect(fix.across).toEqual({ listed: true, costUsd: 2, parts: [expect.objectContaining({ id: `${AR} + ${FIX}`, usd: 2 })] })
    expect([review.costUsd, fix.costUsd]).toEqual([1, 1])
  })
  it('page level: each group is paid once or listed, never both, and distinct groups add up to the session shared total', () => {
    const splits = FUNCTIONS.map((fn) => splitFor(out.rows, fn.id)).filter(Boolean)
    const paid = splits.flatMap((s) => s.paidParts)
    const listed = new Map(splits.flatMap((s) => s.across.parts).map((p) => [p.id, p.usd]))
    expect(new Set(paid.map((p) => p.id)).size).toBe(paid.length)
    expect(paid.some((p) => listed.has(p.id))).toBe(false)
    const distinctUsd = [...paid.map((p) => p.usd), ...listed.values()].reduce((a, b) => a + b, 0)
    expect(distinctUsd).toBe(out.session.shared.usd)
  })
})

describe('splitSession: not-recorded usage per run', () => {
  it('pays each not-recorded run\'s own usage to its function only', () => {
    const out = build({ runs: [run(V1, 0, 30), run(AR, 100, 130, 'automation-review')], main: [entry(5), entry(105), entry(115)], stepSources: { [V1]: {}, [AR]: {} } })
    expect(splitFor(out.rows, 'defect-verify')).toMatchObject({ costUsd: 1, across: { listed: false, costUsd: 0 } })
    expect(splitFor(out.rows, 'automation-review')).toMatchObject({ costUsd: 2, across: { listed: false, costUsd: 0 } })
  })
})

describe('splitSession: ledger rows written before overlap groups', () => {
  const part = (usd, runs) => ({ usd, tokens: null, runs })
  const legacy = { transcriptFound: true, restOfSession: part(0, []), shared: part(1, ['a', 'b']), notRecorded: part(2, ['b']) }
  const row = (runKey, skill, totals) => ({ id: `run-cost:claude:s1:${runKey}`, lane: 'run-cost', facts: { skill, runKey, sessionId: 's1', totals, session: legacy } })
  it('the whole shared part and the whole not-recorded part each read as one group', () => {
    const rows = [row('a', 'defect-verify', { usd: 1, usdSource: 'priced', wallMs: 1 }), row('b', 'defect-verify', null)]
    expect(splitFor(rows, 'defect-verify')).toMatchObject({ costUsd: 4, paidParts: [{ id: 'a + b', usd: 1 }, { id: 'b', usd: 2 }] })
  })
})
