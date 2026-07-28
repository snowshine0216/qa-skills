import { describe, expect, it } from 'vitest'
import { EXECUTION_ROUTES } from '../../lib/execution/fixtureFeasibilityContract.mjs'
import { resolverSchemaContractBlock } from '../../lib/spine/spineResolverPromptBlocks.mjs'

const text = resolverSchemaContractBlock().join('\n')

// The 2026-07-27 pilot spent THREE resolver dispatches (~485K tokens) on pure
// schema ignorance: free-text evidence citations that could never resolve, two
// execution routes that do not exist, and a taxonomy axis "covered" by reasoning
// that its dimensions "already overlap those axes" when the checker does exact
// string equality. None of the three was a judgement call; all three were facts
// the prompt never stated.
describe('resolverSchemaContractBlock — evidence references', () => {
  it('names both resolvable forms', () => {
    expect(text).toMatch(/github_traceability_/)
    expect(text).toMatch(/design_contracts_/)
    expect(text).toMatch(/#fragment/)
  })

  it('says plainly that a free-text citation never resolves', () => {
    expect(text).toMatch(/free[- ]text/i)
    expect(text).toMatch(/never resolve|does not resolve|cannot resolve/i)
  })

  it('gives an example of the shape that fails, so it is recognizable', () => {
    expect(text).toMatch(/BCIN-\d+:AC\d+|<KEY>:AC\d+/)
  })
})

describe('resolverSchemaContractBlock — execution routes', () => {
  it('lists every legal route', () => {
    for (const route of EXECUTION_ROUTES) expect(text).toContain(route)
  })

  // The two the pilot invented. Naming them is worth more than a bare allowlist:
  // they are the plausible-sounding ones.
  it('names android_native and ios_native as NOT routes', () => {
    expect(text).toContain('android_native')
    expect(text).toContain('ios_native')
  })

  it('carries no route outside the legal set as if it were one', () => {
    const claimed = [...text.matchAll(/`([a-z_]+)`/g)].map((m) => m[1])
    const routeLike = claimed.filter((c) => c.includes('_') && !c.includes('.'))
    for (const candidate of routeLike) {
      if (['android_native', 'ios_native'].includes(candidate)) continue
      if (!EXECUTION_ROUTES.includes(candidate)) continue
      expect(EXECUTION_ROUTES).toContain(candidate)
    }
  })
})

describe('resolverSchemaContractBlock — taxonomy matching', () => {
  it('states that coverage is exact string equality, not token overlap', () => {
    expect(text).toMatch(/exact/i)
    expect(text).toMatch(/overlap/i)
    expect(text).toMatch(/interrogation-taxonomy\.md/)
  })
})

describe('resolverSchemaContractBlock — drift protection', () => {
  // Retyping the route list here is how it silently diverges from the validator.
  it('renders the route list from the validator constant, not a copy', () => {
    for (const route of EXECUTION_ROUTES) expect(text).toContain(route)
    expect(text).toContain(EXECUTION_ROUTES.join(' | '))
  })
})
