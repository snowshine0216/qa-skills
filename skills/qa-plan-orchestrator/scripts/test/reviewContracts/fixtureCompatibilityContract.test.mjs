import { describe, it, expect } from 'vitest'
import { validateFixtureCompatibility, buildFixtureCompatibilityCheck } from '../../lib/reviewContracts/fixtureCompatibilityContract.mjs'

// Synthetic plan fixtures ONLY — never touch benchmarks/goldens/parity-map or
// qa-browser-test's coverage-contract-real-plans (Task 4 constraint).
//
// Scenario headers follow the orchestrator's own bullet grammar
// (qaPlanGrammar/qaPlanBulletGrammar.mjs's scenarioBlocks: "* <P#> Title"),
// the same convention executableStepsContract.mjs's tests already assume.

const PRE_REQUISITES_HEADER = [
  '## Pre-Requisites',
  '',
  '### Test Fixtures',
  '| Name | Shape | Purpose |',
  '| --- | --- | --- |',
].join('\n')

describe('validateFixtureCompatibility', () => {
  it('is ok with zero failures/warnings when the referenced fixture satisfies every requirement', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid + 4 selectors | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis; axis-cardinality=3

- EndToEnd
    * <P1> Reorder columns on DSH_BasicGrid
        - Requires fixture capabilities: column-axis; axis-cardinality>=2
        - Open DSH_BasicGrid
            - Drag the third column left
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('fails with the exact unmet detail (per candidate) when a required flag is absent', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis

- EndToEnd
    * <P1> Reorder rows on DSH_BasicGrid
        - Requires fixture capabilities: column-axis; row-axis
        - Open DSH_BasicGrid
            - Drag a row
                - Row order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.ok).toBe(false)
    expect(result.warnings).toEqual([])
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toContain('Reorder rows on DSH_BasicGrid')
    expect(result.failures[0]).toContain('DSH_BasicGrid [row-axis(absent)]')
  })

  it('fails when the fixture declares an explicit axis-cardinality below the required floor', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: axis-cardinality=1

- EndToEnd
    * <P1> Reorder three columns on DSH_BasicGrid
        - Requires fixture capabilities: axis-cardinality>=2
        - Open DSH_BasicGrid
            - Drag column three left
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.ok).toBe(false)
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toContain('DSH_BasicGrid [axis-cardinality(below)]')
  })

  it('emits an advisory (not a failure) when no candidate declares an explicit axis-cardinality', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis

- EndToEnd
    * <P1> Reorder three columns on DSH_BasicGrid
        - Requires fixture capabilities: axis-cardinality>=2
        - Open DSH_BasicGrid
            - Drag column three left
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('Reorder three columns on DSH_BasicGrid')
    expect(result.warnings[0]).toContain('DSH_BasicGrid')
    // The advisory must carry the ACTUAL floor the reviewer has to confirm
    // against, not just the bare token: an advisory that says
    // "axis-cardinality>=undefined" tells the Phase 5 reviewer nothing.
    expect(result.warnings[0]).toContain('axis-cardinality>=2')
    expect(result.warnings[0]).not.toContain('undefined')
  })

  it('names only the UNMET requirements in the advisory, not the ones the candidate already satisfies', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis

- EndToEnd
    * <P1> Reorder three columns on DSH_BasicGrid
        - Requires fixture capabilities: column-axis; axis-cardinality>=2
        - Open DSH_BasicGrid
            - Drag column three left
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('axis-cardinality>=2')
    expect(result.warnings[0]).not.toContain('column-axis')
  })

  it('keeps the advisory verdict on a mixed advisory/fails scenario but still names the definitively-failing candidates', () => {
    // A possibly-satisfying candidate (unknown cardinality) means we genuinely
    // cannot fail deterministically — the advisory verdict is correct. But the
    // reviewer must still SEE the candidate that definitively cannot satisfy,
    // otherwise a real, provable mismatch is silently dropped from the report.
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_Unknown | grid | no explicit cardinality declared |
| DSH_Below | grid | explicit cardinality below the floor |
Fixture: DSH_Unknown
Provides fixture capabilities: column-axis
Fixture: DSH_Below
Provides fixture capabilities: column-axis; axis-cardinality=1

- EndToEnd
    * <P1> Reorder columns on DSH_Unknown and on DSH_Below
        - Requires fixture capabilities: column-axis; axis-cardinality>=2
        - Open DSH_Unknown
            - Drag column three left
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('DSH_Unknown')
    expect(result.warnings[0]).toContain('axis-cardinality>=2')
    expect(result.warnings[0]).toContain('DSH_Below [axis-cardinality(below)]')
  })

  it('is ok (zero failures) when a plan has no capability annotations at all (backward compatible)', () => {
    const md = `
## Pre-Requisites

### Test Fixtures
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |

- EndToEnd
    * <P1> Open the dashboard
        - Open DSH_BasicGrid
            - Dashboard loads
`
    expect(validateFixtureCompatibility(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('is ok when one referenced candidate satisfies even though another referenced candidate does not', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_Weak | grid | insufficient |
| DSH_Strong | grid + selectors | sufficient |
Fixture: DSH_Weak
Provides fixture capabilities: column-axis
Fixture: DSH_Strong
Provides fixture capabilities: column-axis; axis-cardinality=4

- EndToEnd
    * <P1> Reorder columns using DSH_Weak or DSH_Strong
        - Requires fixture capabilities: column-axis; axis-cardinality>=2
        - Open DSH_Strong
            - Drag a column
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('fails a rule-2 axis/layout flag requirement satisfied only "by prose" (fixture declares nothing)', () => {
    // DSH_Empty is declared (Fixture: line present) but has no Provides line at
    // all — it declares NOTHING. The scenario mentions it verbatim but that is
    // prose, not a capability declaration, so a non-numeric axis-class flag
    // requirement must still deterministically fail (rule 2).
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_Empty | grid | placeholder |
Fixture: DSH_Empty

- EndToEnd
    * <P1> Reorder the layout structure on DSH_Empty
        - Requires fixture capabilities: layout-axis
        - Open DSH_Empty
            - Drag a section
                - Layout updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('DSH_Empty [layout-axis(absent)]')
  })

  it('fails when the scenario references no fixture declared in Pre-Requisites at all', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis; axis-cardinality=3

- EndToEnd
    * <P1> Reorder columns on an undeclared dashboard
        - Requires fixture capabilities: column-axis
        - Open the dashboard
            - Drag a column
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.ok).toBe(false)
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toContain('references no fixture declared in ## Pre-Requisites')
  })

  it('binds a fixture referenced only through a Common Setup block the scenario cites', () => {
    // Review finding: real plans hoist the fixture reference into `## Common
    // Setup` (the phase4a contract MANDATES that for shared preambles) and the
    // scenario then says only "From Common Setup CS-1". Scanning the scenario
    // block alone found zero candidates for 83/83 BCIN-8337 scenarios, so this
    // gate would have hard-failed every one of them.
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis; axis-cardinality=3

## Common Setup
### CS-1
    - Sign in as USR_Owner and open DSH_BasicGrid in editing mode

- EndToEnd
    * <P1> Reorder columns in the grid
        - Requires fixture capabilities: column-axis; axis-cardinality>=2
        - From Common Setup CS-1, then open the column menu
            - Drag the third column left
                - Column order updates
`
    expect(validateFixtureCompatibility(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('resolves the multi-segment Common Setup ids exhaustive-mode plans emit', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis; axis-cardinality=3

## Common Setup
### CS-su-p1-1
    - Open DSH_BasicGrid in editing mode

- EndToEnd
    * <P1> Reorder columns in the grid
        - Requires fixture capabilities: column-axis; axis-cardinality>=2
        - From Common Setup CS-su-p1-1, then open the column menu
            - Drag the third column left
                - Column order updates
`
    expect(validateFixtureCompatibility(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('advises rather than fails when the scenario binds no capability-declaring fixture', () => {
    // Review finding: a Form-A table row with no `Fixture:` annotation is the
    // ONLY shape the real plans use. Hard-failing it sent the author to inspect
    // a table row that was already correct, and contradicted rule 3 — a fixture
    // declaring nothing is strictly MORE unknown than one with unknown
    // cardinality, so it must not be the one that fails deterministically.
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |

- EndToEnd
    * <P1> Reorder columns on DSH_BasicGrid
        - Requires fixture capabilities: column-axis
        - Open DSH_BasicGrid
            - Drag a column
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('Reorder columns on DSH_BasicGrid')
    // Must NOT claim the fixture is undeclared — it is right there in the table.
    expect(result.warnings[0]).not.toContain('references no fixture declared')
  })

  it('folds multiple "Requires fixture capabilities:" lines under one scenario into one requirement set', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis

- EndToEnd
    * <P1> Reorder columns on DSH_BasicGrid
        - Requires fixture capabilities: column-axis
        - Requires fixture capabilities: row-axis
        - Open DSH_BasicGrid
            - Drag a column
                - Column order updates
`
    const result = validateFixtureCompatibility(md)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('row-axis(absent)')
  })
})

describe('buildFixtureCompatibilityCheck (zero-or-one runValidations entry)', () => {
  it('appends zero checks for a plan with no "Requires fixture capabilities:" annotations', () => {
    const md = `
## Pre-Requisites

> No additional fixtures required — the feature exercises existing project objects.

- EndToEnd
    * <P1> Open the dashboard
        - Open the dashboard
            - Dashboard loads
`
    expect(buildFixtureCompatibilityCheck('phase6 fixture capability compatibility', md, { run: {}, phaseId: 'phase6' })).toEqual([])
  })

  it('appends exactly one check entry, carrying the given label and advisoryContext, when annotations are present', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_BasicGrid | grid | tests |
Fixture: DSH_BasicGrid
Provides fixture capabilities: column-axis; axis-cardinality=3

- EndToEnd
    * <P1> Reorder columns on DSH_BasicGrid
        - Requires fixture capabilities: column-axis; axis-cardinality>=2
        - Open DSH_BasicGrid
            - Drag the third column left
                - Column order updates
`
    const advisoryContext = { run: {}, phaseId: 'phase6' }
    const checks = buildFixtureCompatibilityCheck('phase6 fixture capability compatibility', md, advisoryContext)
    expect(checks).toHaveLength(1)
    expect(checks[0].label).toBe('phase6 fixture capability compatibility')
    expect(checks[0].advisoryContext).toBe(advisoryContext)
    expect(checks[0].result).toEqual({ ok: true, failures: [], warnings: [] })
  })
})
