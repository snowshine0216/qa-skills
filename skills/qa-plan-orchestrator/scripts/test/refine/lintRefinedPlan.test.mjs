import { describe, it, expect } from 'vitest'

const lint = import('../../lib/refine/lintRefinedPlan.mjs')

describe('lintRefinedPlan', () => {
  it('rejects duplicate top-level sections, off-style scenarios, and scenarios without steps', async () => {
    const { lintRefinedPlan } = await lint
    const plan = [
      '- Core Functional Flows',
      '    - Delivery',
      '        * <P1> Styled scenario',
      '            - Its step',
      '        * <P1> Another styled scenario',
      '            - Its step',
      '        - <P1> Wrong marker and no steps',
      '- Core Functional Flows',
    ].join('\n')

    expect(lintRefinedPlan(plan)).toEqual({
      ok: false,
      failures: expect.arrayContaining([
        expect.stringMatching(/duplicate top-level section.*Core Functional Flows/i),
        expect.stringMatching(/marker.*depth 2/i),
        expect.stringMatching(/no step children.*Wrong marker and no steps/i),
      ]),
    })
  })

  it('rejects a scenario whose only descendant is a nested scenario', async () => {
    const { lintRefinedPlan } = await lint
    const plan = [
      '- Category',
      '    - Subcategory',
      '        * <P1> Parent without direct step',
      '            * <P2> Nested scenario',
      '                - A real child step',
    ].join('\n')

    expect(lintRefinedPlan(plan)).toEqual({
      ok: false,
      failures: expect.arrayContaining([
        expect.stringMatching(/no step children.*Parent without direct step/i),
      ]),
    })
  })
})
