import { describe, expect, it } from 'vitest'
import { validatePhase4aFragment } from '../../lib/promptDrafting/phase4aFragmentValidation.mjs'

const cleanFragment = `## Common Setup
### CS-su-p1-1
    - Sign in and open the History panel.

- Snapshot delivery
    * <P1> Offer Snapshot as a delivery type
        - Applies to: Library-Dashboard/history
        - Iterates: delivery-type = snapshot
            - Open the delivery type selector.
                - Snapshot is offered beside Email.
`

describe('validatePhase4aFragment', () => {
  it('accepts the exact 0/4/8/12/16 fragment grammar', () => {
    expect(validatePhase4aFragment(cleanFragment)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('rejects legacy executable labels inside one fragment', () => {
    const invalid = cleanFragment.replace('Open the delivery type selector.', 'Action: Open the delivery type selector.')
    const result = validatePhase4aFragment(invalid)
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/Action:|legacy/i)
  })

  it('rejects a scenario and its leaves shifted four spaces too shallow', () => {
    const invalid = cleanFragment
      .replace('    * <P1>', '* <P1>')
      .replace(/        - Applies/g, '    - Applies')
      .replace(/        - Iterates/g, '    - Iterates')
      .replace(/            - Open/g, '        - Open')
      .replace(/                - Snapshot/g, '            - Snapshot')
    const result = validatePhase4aFragment(invalid)
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/scenario.*4 spaces|depth/i)
  })

  it('rejects flush-left Common Setup steps', () => {
    const invalid = cleanFragment.replace('    - Sign in and open the History panel.', '- Sign in and open the History panel.')
    const result = validatePhase4aFragment(invalid)
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/Common Setup|scenario layer/i)
  })
})
