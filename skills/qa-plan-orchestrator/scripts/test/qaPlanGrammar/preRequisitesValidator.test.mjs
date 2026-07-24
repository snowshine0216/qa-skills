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

// Task 3 (checklist 4, upstream fixture capability grammar, fix B1/B2): fixture
// rows may carry `Fixture:`/`Provides fixture capabilities:` annotation lines
// (the same grammar qa-browser-test's parseQaPlan consumes, delegated to
// lib/fixture-capabilities.mjs — never reimplemented here). The validator must
// expose the parsed per-fixture `provides` alongside its pre-existing warn-only
// declared-vs-referenced cross-ref, which stays byte-identical.
describe('validatePreRequisites — capability annotation intake (Task 3, C4)', () => {
  it('exposes per-fixture Provides capabilities parsed via lib/fixture-capabilities.mjs', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid + 4 selectors | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis; axis-cardinality=2

- EndToEnd
    * Foo
        - Open DSH_BasicGrid
            - works
`
    const { warnings, fixtures } = validatePreRequisites(md)
    expect(warnings).toEqual([])
    expect(fixtures).toEqual({
      DSH_BasicGrid: { provides: [{ token: 'column-axis' }, { token: 'axis-cardinality', value: 2 }] },
    })
  })

  it('keeps the existing dead-fixture warning unaffected by Provides annotations', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis
| DSH_Unused | grid | dead |

- EndToEnd
    * Foo
        - Open DSH_BasicGrid
            - works
`
    const { warnings, fixtures } = validatePreRequisites(md)
    expect(warnings.some(w => /DSH_Unused.*never referenced|dead fixture/i.test(w))).toBe(true)
    expect(fixtures.DSH_BasicGrid.provides).toEqual([{ token: 'column-axis' }])
  })

  it('keeps the existing undeclared-fixture warning unaffected by Provides annotations', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis

- EndToEnd
    * Foo
        - Open DSH_NotDefined
            - works
`
    const { warnings } = validatePreRequisites(md)
    expect(warnings.some(w => /DSH_NotDefined/.test(w))).toBe(true)
  })

  it('defaults fixtures to {} when no capability annotations are present (backward compatible)', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |

- EndToEnd
    * Foo
        - Open DSH_BasicGrid
            - works
`
    const { warnings, fixtures } = validatePreRequisites(md)
    expect(warnings).toEqual([])
    expect(fixtures).toEqual({})
  })

  it('defaults fixtures to {} when the Pre-Requisites section is missing entirely', () => {
    const md = `
# Feature QA Plan — X

- EndToEnd
    * Foo
        - works
`
    const { fixtures } = validatePreRequisites(md)
    expect(fixtures).toEqual({})
  })

  it('defaults fixtures to {} for Form B ("No additional fixtures required")', () => {
    const md = `
## Pre-Requisites

> No additional fixtures required — the feature exercises existing project objects.

- EndToEnd
    * Foo
        - Open the dashboard
            - works
`
    const { fixtures } = validatePreRequisites(md)
    expect(fixtures).toEqual({})
  })

  it('a Provides line attaches to whichever Fixture: line most recently preceded it', () => {
    const md = `
## Pre-Requisites

### Test Dashboards
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_A | grid | first |
| DSH_B | grid | second |
Fixture: DSH_A
Provides fixture capabilities: alpha
Fixture: DSH_B
Provides fixture capabilities: beta

- EndToEnd
    * Foo
        - Open DSH_A and DSH_B
            - works
`
    const { fixtures } = validatePreRequisites(md)
    expect(fixtures).toEqual({
      DSH_A: { provides: [{ token: 'alpha' }] },
      DSH_B: { provides: [{ token: 'beta' }] },
    })
  })
})
