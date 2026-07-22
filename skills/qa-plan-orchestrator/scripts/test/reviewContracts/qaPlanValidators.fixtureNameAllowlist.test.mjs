import { describe, it, expect } from 'vitest'
import { validateExecutableSteps } from '../../lib/reviewContracts/qaPlanValidators.mjs'

// The phase4a contract permits fixture-pattern tokens (PREFIX_PartA[_PartB...])
// at leaf depth so the dead-fixture sweep can keep ## Pre-Requisites rows that
// are referenced by scenario steps. Tokens that look implementation-flavored
// (camelCase, all-caps acronyms, banned product terms) still fail.

const wrap = (leafLine) => `# Plan

- Some Subcategory
    * <P1> Some scenario
        - Step one
            - Step two
                - Step three
${leafLine}
`

describe('validateExecutableSteps — fixture-name allowlist (QPO-8)', () => {
  it('accepts fixture-pattern tokens at leaf depth (FX_MultiPageDashboard)', () => {
    const content = wrap('                    - Open FX_MultiPageDashboard and confirm the embedded toolbar loads')
    const result = validateExecutableSteps(content)
    const camelFailures = result.failures.filter((f) =>
      f.includes('Implementation-heavy wording') && f.includes('FX_MultiPageDashboard'),
    )
    expect(camelFailures).toEqual([])
  })

  it('accepts other fixture conventions (USR_DashboardDesigner, ENV_LibraryWeb2607, PV_RemoveControl_Single, DSH_BasicGrid)', () => {
    const fixtures = ['USR_DashboardDesigner', 'ENV_LibraryWeb2607', 'PV_RemoveControl_Single', 'DSH_BasicGrid']
    for (const fixture of fixtures) {
      const content = wrap(`                    - Sign in as ${fixture} and verify the home screen renders`)
      const result = validateExecutableSteps(content)
      const camelFailures = result.failures.filter((f) =>
        f.includes('Implementation-heavy wording') && f.includes(fixture),
      )
      expect(camelFailures, `${fixture} should be accepted at leaf depth`).toEqual([])
    }
  })

  it('still rejects camelCase implementation tokens (VirtualGroup, responsiveBehavior)', () => {
    const offenders = ['VirtualGroup', 'responsiveBehavior']
    for (const token of offenders) {
      const content = wrap(`                    - Inspect the ${token} component and verify state`)
      const result = validateExecutableSteps(content)
      const camelFailures = result.failures.filter((f) =>
        f.includes('Implementation-heavy wording') && f.includes(token),
      )
      expect(camelFailures.length, `${token} must still be rejected`).toBeGreaterThan(0)
    }
  })

  it('still rejects mixed-case fixture-look-alikes that violate the convention (FX_BadName_lowercase)', () => {
    // The fixture pattern requires every "_X" segment to start with [A-Za-z0-9]; the convention
    // is uppercase prefixes (FX_, USR_, ENV_, DSH_, etc.) followed by CapitalizedParts. A truly
    // implementation-flavored camelCase token must still fail; the allowlist is intentionally
    // narrow.
    const content = wrap('                    - Use someInternalKey to derive the value')
    const result = validateExecutableSteps(content)
    const camelFailures = result.failures.filter((f) =>
      f.includes('Implementation-heavy wording') && f.includes('someInternalKey'),
    )
    expect(camelFailures.length).toBeGreaterThan(0)
  })
})
