import { describe, it, expect } from 'vitest'
import { mergeInjections } from '../../lib/xfAudit/xfAuditTransformer.mjs'

const FULL_DRAFT = `# Plan

## EndToEnd
- E2E1

## Core Functional Flows
- Core1

## Error Handling / Recovery
- Err1

## Regression / Known Risks
- Reg1

## Compatibility
- Compat1

## Security
## i18n
## Accessibility
## Performance / Resilience
## Out of Scope / Assumptions
`

describe('mergeInjections — AC-TRANSFORM-7', () => {
  it('appends scenarios to existing canonical layer', () => {
    const scenariosByCategory = {
      'Regression / Known Risks': [
        { priority: 'P1', title: '[XF-xf_a] Re-enter', body: 'body line' },
      ],
    }
    const out = mergeInjections(FULL_DRAFT, scenariosByCategory)
    const regSection = out.match(/## Regression \/ Known Risks\n([\s\S]*?)(?=\n## )/)
    expect(regSection).not.toBeNull()
    expect(regSection[1]).toContain('[XF-xf_a] Re-enter')
    expect(regSection[1]).toContain('Reg1')  // existing content preserved
  })

  it('auto-creates missing canonical layer at canonical position', () => {
    const draftMissingReg = FULL_DRAFT.replace(/## Regression \/ Known Risks\n- Reg1\n\n/, '')
    const out = mergeInjections(draftMissingReg, {
      'Regression / Known Risks': [{ priority: 'P1', title: '[XF-xf_a] New', body: 'b' }],
    })
    expect(out).toContain('## Regression / Known Risks')
    // Must appear between Error Handling/Recovery and Compatibility
    const errIdx = out.indexOf('## Error Handling / Recovery')
    const regIdx = out.indexOf('## Regression / Known Risks')
    const compatIdx = out.indexOf('## Compatibility')
    expect(errIdx).toBeLessThan(regIdx)
    expect(regIdx).toBeLessThan(compatIdx)
  })

  it('appends at EOF when canonical layer is last and absent', () => {
    const onlyEndToEnd = `# Plan\n\n## EndToEnd\n- E1\n`
    const out = mergeInjections(onlyEndToEnd, {
      'Out of Scope / Assumptions': [{ priority: 'P1', title: '[XF-xf_c] Last', body: 'b' }],
    })
    expect(out).toContain('## Out of Scope / Assumptions')
    expect(out.indexOf('## Out of Scope / Assumptions')).toBeGreaterThan(out.indexOf('## EndToEnd'))
  })

  it('skips cross-cut AC entries (handled by appendCrossCutBullets)', () => {
    const out = mergeInjections(FULL_DRAFT, {
      'cross-cut AC': [{ priority: 'P1', title: '[XF-xf_d] ignored here', body: 'b' }],
    })
    expect(out).toBe(FULL_DRAFT)
  })

  it('immutability: input draft string unchanged', () => {
    const snapshot = FULL_DRAFT
    mergeInjections(FULL_DRAFT, { 'Compatibility': [{ priority: 'P1', title: '[XF-x] t', body: 'b' }] })
    expect(FULL_DRAFT).toBe(snapshot)
  })

  it('adds XF scenarios inside an indent-0 bullet canonical layer without creating an ATX duplicate at EOF', () => {
    const draft = [
      '# Plan',
      '- EndToEnd',
      '    - Journey',
      '        * <P1> Existing journey',
      '- Core Functional Flows',
      '    - Delivery',
      '        * <P1> Existing delivery flow',
      '- Error Handling / Recovery',
    ].join('\n')

    const out = mergeInjections(draft, {
      'Core Functional Flows': [{ priority: 'P1', title: '[XF-xf_1] Verify delivery constraint', body: 'The constraint is enforced' }],
    })

    expect(out).toContain('- Core Functional Flows')
    expect(out).toContain('[XF-xf_1] Verify delivery constraint')
    expect(out).not.toContain('## Core Functional Flows')
    expect(out.indexOf('[XF-xf_1] Verify delivery constraint')).toBeLessThan(out.indexOf('- Error Handling / Recovery'))
  })

  it('creates an absent canonical XF layer with the surrounding bullet grammar', () => {
    const draft = [
      '# Plan',
      '* EndToEnd',
      '    * Journey',
      '        * <P1> Existing journey',
      '* Error Handling / Recovery',
    ].join('\n')

    const out = mergeInjections(draft, {
      'Core Functional Flows': [{ priority: 'P1', title: '[XF-xf_2] New flow', body: 'It works' }],
    })

    expect(out).toContain('* Core Functional Flows')
    expect(out).not.toContain('## Core Functional Flows')
    expect(out.indexOf('* EndToEnd')).toBeLessThan(out.indexOf('* Core Functional Flows'))
    expect(out.indexOf('* Core Functional Flows')).toBeLessThan(out.indexOf('* Error Handling / Recovery'))
  })
})
