import { describe, it, expect } from 'vitest'
import { resolvePlanPair } from '../lib/resolvePlanPair.mjs'

describe('resolvePlanPair', () => {
  it('derives a KEY label from an orchestrator-output path', () => {
    const out = resolvePlanPair(
      '/repo/output/qa-plan-orchestrator/BCED-4819/qa_plan_final.md',
      '/elsewhere/copy-group-plan.md',
      '/repo',
    )
    expect(out).toEqual({
      mode: 'compare-plans',
      planAPath: '/repo/output/qa-plan-orchestrator/BCED-4819/qa_plan_final.md',
      planBPath: '/elsewhere/copy-group-plan.md',
      labelA: 'BCED-4819',
      labelB: 'copy-group-plan',
      runDir: '/repo/output/qa-plan-gap-miner/compare/BCED-4819__vs__copy-group-plan',
    })
  })

  it('uses basename-without-extension when path is not under orchestrator output', () => {
    const out = resolvePlanPair(
      '/tmp/proposed-plan.md',
      '/tmp/reference-plan.md',
      '/repo',
    )
    expect(out.labelA).toBe('proposed-plan')
    expect(out.labelB).toBe('reference-plan')
    expect(out.runDir).toBe('/repo/output/qa-plan-gap-miner/compare/proposed-plan__vs__reference-plan')
  })

  it('slugifies labels containing spaces or other unsafe characters', () => {
    const out = resolvePlanPair('/tmp/my plan.md', '/tmp/their plan!.md', '/repo')
    expect(out.runDir).toMatch(/my-plan__vs__their-plan-/)
  })

  it('throws on non-string inputs', () => {
    expect(() => resolvePlanPair(null, '/b', '/r')).toThrow(/planAPath/)
    expect(() => resolvePlanPair('/a', null, '/r')).toThrow(/planBPath/)
    expect(() => resolvePlanPair('/a', '/b', null)).toThrow(/repoRoot/)
  })

  it('does not perform fs I/O (pure function)', () => {
    const a = resolvePlanPair('/nope1.md', '/nope2.md', '/nonexistent')
    const b = resolvePlanPair('/nope1.md', '/nope2.md', '/nonexistent')
    expect(a).toEqual(b)
  })
})
