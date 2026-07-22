import { describe, it, expect } from 'vitest'
import { validatePreRequisites } from '../../lib/qaPlanGrammar/preRequisitesValidator.mjs'

describe('validatePreRequisites', () => {
  it('returns no warnings when section is present in form A and all fixture refs resolve', () => {
    const md = `
# Feature QA Plan — X

## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid + 4 selectors | tests |

- EndToEnd
    * Foo
        - Open DSH_BasicGrid
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings).toEqual([])
  })

  it('returns no warnings when section is present in form B', () => {
    const md = `
# Feature QA Plan — X

## Pre-Requisites

> No additional fixtures required — the feature exercises existing project objects.

- EndToEnd
    * Foo
        - Open the dashboard
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings).toEqual([])
  })

  it('warns when section is missing entirely', () => {
    const md = `
# Feature QA Plan — X

- EndToEnd
    * Foo
        - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings.length).toBeGreaterThan(0)
    expect(warnings[0]).toMatch(/Pre-Requisites/i)
  })

  it('warns when scenarios reference a fixture not declared in the section', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |

- EndToEnd
    * Foo
        - Open DSH_NotDefined
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings.some(w => /DSH_NotDefined/.test(w))).toBe(true)
  })

  it('warns when a fixture is declared but never referenced (dead fixture)', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |
| DSH_Unused | grid | dead |

- EndToEnd
    * Foo
        - Open DSH_BasicGrid
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings.some(w => /DSH_Unused.*never referenced|dead fixture/i.test(w))).toBe(true)
  })
})
