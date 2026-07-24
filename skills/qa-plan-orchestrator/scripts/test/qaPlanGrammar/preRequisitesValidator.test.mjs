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

// Task 5 Step 4: typed prerequisite kinds + physical_base normalization.
// Header-aware parsing is ADDITIVE — plans without Kind/Physical Base columns
// keep the exact legacy behavior asserted above.
describe('validatePreRequisites — typed kinds and physical_base', () => {
  const typedSection = (rows) => `
## Pre-Requisites

### Fixtures
| Name | Kind | Physical Base | Purpose |
| --- | --- | --- | --- |
${rows}

- EndToEnd
    * Foo
        - Open RPT_ColMetricFlat as Flat structure
            - works
`

  it('accepts alias rows sharing one physical_base without dead-fixture noise', () => {
    const md = typedSection([
      '| Flat structure | strategy_object | RPT_ColMetricFlat | alias |',
      '| Column-axis metric report | strategy_object | RPT_ColMetricFlat | alias |',
    ].join('\n'))
    const { warnings } = validatePreRequisites(md)
    expect(warnings).toEqual([])
  })

  it('warns when a strategy_object row omits physical_base while the column exists', () => {
    const md = typedSection('| RPT_Orphan | strategy_object |  | no base |')
    const { warnings } = validatePreRequisites(md)
    expect(warnings.some((w) => /physical_base/.test(w) && /RPT_Orphan/.test(w))).toBe(true)
  })

  it('warns on an unknown prerequisite kind', () => {
    const md = typedSection('| RPT_ColMetricFlat | gadget | RPT_ColMetricFlat | bad kind |')
    const { warnings } = validatePreRequisites(md)
    expect(warnings.some((w) => /unknown prerequisite kind/i.test(w) && /gadget/.test(w))).toBe(true)
  })

  it('does not flag account/environment/build rows as dead fixtures', () => {
    const md = typedSection([
      '| RPT_ColMetricFlat | strategy_object | RPT_ColMetricFlat | fixture |',
      '| USR_LimitedACG | account |  | non-admin runs |',
      '| tec-l-1183620 | environment |  | target env |',
      '| 11.6.0700.00783 | build |  | build under test |',
    ].join('\n'))
    const { warnings } = validatePreRequisites(md)
    expect(warnings).toEqual([])
  })
})
