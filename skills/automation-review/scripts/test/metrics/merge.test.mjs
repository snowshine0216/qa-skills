import { describe, expect, it } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { ownerExample } from '../../../../../lib/task-metrics/tests/fixtures.mjs'
import { carryOver, mergeRecord } from '../../lib/metrics/merge.mjs'

const base = () => ({ ...ownerExample(), evidence: [] })
const hand = { kind: 'hand', started_at: '2026-11-26T14:00:00+08:00', ended_at: '2026-11-26T14:20:00+08:00', outcome: 'PASS', model: 'claude-sonnet-5-5', elapsed_seconds: 1200, llm_cost_usd: 0.4 }

describe('mergeRecord', () => {
  it('returns the fresh record when none is stored', () => {
    expect(mergeRecord(null, base())).toEqual(base())
  })

  it('appends only new attempts, never rewrites earlier ones, keeps totals consistent', () => {
    const fresh = { ...base(), attempts: [...base().attempts, { ...hand, n: 3 }] }
    const merged = mergeRecord(base(), fresh)
    expect(merged.attempts.slice(0, 2)).toEqual(base().attempts)
    expect(merged.attempts).toHaveLength(3)
    expect(merged.llm_cost_usd).toBeCloseTo(1.22)
    expect(validateTaskMetrics(merged)).toEqual([])
  })

  it('keeps the first call and a settled evaluation when the new write sees no settling event', () => {
    const settled = { ...base(), reference_verdict: 'SCRIPT', evaluation: { outcome_correct: true, evidence_sufficient: true, failure_category: 'IMAGE' } }
    const merged = mergeRecord(settled, { ...base(), agent_verdict: 'SCRIPT' })
    expect(merged).toMatchObject({ agent_verdict: 'IMAGE', reference_verdict: 'SCRIPT' })
    expect(merged.evaluation.outcome_correct).toBe(true)
  })
})

describe('carryOver (a later fire of the same round)', () => {
  const own = () => ({ ...base(), attempts: [{ ...hand, n: 1, kind: 'judge' }], attempt: 1, elapsed_seconds: 1200, llm_cost_usd: 0.4 })

  it('puts the earlier attempts first and this fire as one re-review attempt', () => {
    const out = carryOver({ record: own(), earlier: base(), parentChanged: false })
    expect(out.attempts.map((a) => a.kind)).toEqual(['judge', 'judge-repair', 're-review'])
    expect(out.attempt).toBe(3)
    expect(validateTaskMetrics(out)).toEqual([])
  })

  it('names it re-run when the round parent build changed, and ignores another round', () => {
    expect(carryOver({ record: own(), earlier: base(), parentChanged: true }).attempts.at(-1).kind).toBe('re-run')
    expect(carryOver({ record: own(), earlier: { ...base(), round_id: 'grid@other' }, parentChanged: false })).toEqual(own())
  })

  it('a re-merge of the same fire does not add the folded attempts again', () => {
    const first = carryOver({ record: own(), earlier: base(), parentChanged: false })
    expect(mergeRecord(first, own()).attempts).toHaveLength(3)
  })
})
