// Fix round 1, Finding 1: buildRefineDiffPrompt's spine annotation used to be a single
// unconditional line ("re-run coverage_spine.json dimensions, if present") regardless of
// what actually happened this round — false whenever (a) no prior spine existed (no
// dispatch ever happens) or (b) the resolver output was degraded (the stale spine was kept
// unrefreshed). The qa-refine-diff role doc (.claude/agents/qa-refine-diff.agent.md,
// 8cb01cb3) already documents three distinct cases; this pins the dynamic per-round prompt
// to describe the SAME three cases via an explicit spineStatus param, wired from
// resolveRefineSpine's real outcome (see refine.spineResolve.test.mjs / refine.runSmoke.test.mjs
// for the subprocess-level integration).
import { describe, it, expect } from 'vitest'
import { buildRefineDiffPrompt } from '../lib/refine.mjs'

const BASE_ARGS = {
  featureId: 'BCIN-9500',
  finalPath: '/run/qa_plan_final.md',
  contextDir: '/run/context',
  spinePath: '/run/coverage_spine.json',
  dispositionsPath: '/run/refine_dispositions.json',
}

describe('buildRefineDiffPrompt — spine annotation reflects the real refresh outcome (Finding 1)', () => {
  it('refreshed: says the spine WAS re-resolved against this round\'s new evidence', () => {
    const prompt = buildRefineDiffPrompt({ ...BASE_ARGS, spineStatus: 'refreshed' })
    expect(prompt).toContain(BASE_ARGS.spinePath)
    expect(prompt).toMatch(/re-resolved against this round's new evidence/)
    expect(prompt).not.toMatch(/re-run coverage_spine\.json dimensions, if present/)
    expect(prompt).not.toMatch(/NOT re-resolved this round/)
  })

  it('stale: says this is the EXISTING spine, NOT re-resolved this round, and may lag', () => {
    const prompt = buildRefineDiffPrompt({ ...BASE_ARGS, spineStatus: 'stale' })
    expect(prompt).toContain(BASE_ARGS.spinePath)
    expect(prompt).toMatch(/EXISTING spine — NOT re-resolved this round; may lag the new evidence/)
    expect(prompt).not.toMatch(/re-resolved against this round's new evidence/)
  })

  it('absent: omits the spine line entirely — there is nothing at spinePath to point at', () => {
    const prompt = buildRefineDiffPrompt({ ...BASE_ARGS, spineStatus: 'absent' })
    expect(prompt).not.toContain(BASE_ARGS.spinePath)
    expect(prompt).not.toMatch(/coverage_spine\.json/)
    // The rest of the prompt (baseline, context dir, output instruction) is untouched.
    expect(prompt).toContain(BASE_ARGS.finalPath)
    expect(prompt).toContain(BASE_ARGS.contextDir)
    expect(prompt).toContain(BASE_ARGS.dispositionsPath)
  })
})
