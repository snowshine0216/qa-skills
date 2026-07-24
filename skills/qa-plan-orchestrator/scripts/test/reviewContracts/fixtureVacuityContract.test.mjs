import { describe, it, expect } from 'vitest'
import { lintVacuousAssertions, buildVacuityLintCheck, VACUITY_ASSERTION_PATTERNS } from '../../lib/reviewContracts/fixtureVacuityContract.mjs'

// Synthetic plan fixtures ONLY — never touch benchmarks/goldens/parity-map or
// qa-browser-test's coverage-contract-real-plans (checklist 4 constraint).

const PRE_REQUISITES_HEADER = [
  '## Pre-Requisites',
  '',
  '### Test Fixtures',
  '| Name | Shape | Purpose |',
  '| --- | --- | --- |',
].join('\n')

// One reorder assertion on a leaf expected-outcome line, bound to `fixture`.
function planWith(fixtureBlock, fixtureName, leaf = 'The columns are reordered to C, A, B') {
  return `
${PRE_REQUISITES_HEADER}
${fixtureBlock}

- EndToEnd
    * <P1> Reorder columns on ${fixtureName}
        - Open ${fixtureName}
            - Drag the last column to the front
                - ${leaf}
`
}

describe('lintVacuousAssertions', () => {
  it('fails deterministically when every bound fixture explicitly declares axis-cardinality below 2', () => {
    const md = planWith(
      ['| DSH_Single | single-column grid | tests |', 'Fixture: DSH_Single', 'Provides fixture capabilities: column-axis; axis-cardinality=1'].join('\n'),
      'DSH_Single',
    )
    const result = lintVacuousAssertions(md)
    expect(result.ok).toBe(false)
    expect(result.warnings).toEqual([])
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0]).toContain('Reorder columns on DSH_Single')
    expect(result.failures[0]).toContain('DSH_Single (axis-cardinality=1)')
  })

  it('advises (never fails) when a bound fixture declares no explicit axis-cardinality', () => {
    const md = planWith(
      ['| DSH_Unknown | grid | tests |', 'Fixture: DSH_Unknown', 'Provides fixture capabilities: column-axis'].join('\n'),
      'DSH_Unknown',
    )
    const result = lintVacuousAssertions(md)
    expect(result.ok).toBe(true)
    expect(result.failures).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('Reorder columns on DSH_Unknown')
    expect(result.warnings[0]).toContain('DSH_Unknown (no explicit axis-cardinality)')
  })

  it('passes when the bound fixture declares axis-cardinality=2', () => {
    const md = planWith(
      ['| DSH_Pair | two-column grid | tests |', 'Fixture: DSH_Pair', 'Provides fixture capabilities: column-axis; axis-cardinality=2'].join('\n'),
      'DSH_Pair',
    )
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('passes when ANY bound fixture reaches the floor, even alongside a below-floor one', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_Single | single-column grid | too narrow |
| DSH_Wide | four-column grid | wide enough |
Fixture: DSH_Single
Provides fixture capabilities: column-axis; axis-cardinality=1
Fixture: DSH_Wide
Provides fixture capabilities: column-axis; axis-cardinality=4

- EndToEnd
    * <P1> Reorder columns on DSH_Single or DSH_Wide
        - Open DSH_Wide
            - Drag the last column to the front
                - The columns are reordered to C, A, B
`
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('emits no verdict when the scenario binds no declared fixture (empty-set vacuity must not fail)', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_Single | single-column grid | tests |
Fixture: DSH_Single
Provides fixture capabilities: column-axis; axis-cardinality=1

- EndToEnd
    * <P1> Reorder columns on some undeclared dashboard
        - Open the dashboard
            - Drag the last column to the front
                - The columns are reordered to C, A, B
`
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('does not match "remove" as a "move" assertion (keyword-class boundary)', () => {
    const md = planWith(
      ['| DSH_Single | single-column grid | tests |', 'Fixture: DSH_Single', 'Provides fixture capabilities: column-axis; axis-cardinality=1'].join('\n'),
      'DSH_Single',
      'The column is removed before the totals row',
    )
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('matches a move-before assertion with intervening words', () => {
    const md = planWith(
      ['| DSH_Single | single-column grid | tests |', 'Fixture: DSH_Single', 'Provides fixture capabilities: column-axis; axis-cardinality=1'].join('\n'),
      'DSH_Single',
      'Column C moves before column A',
    )
    const result = lintVacuousAssertions(md)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('Column C moves before column A')
  })

  it('does not read ordinary sequencing prose as a move-before assertion', () => {
    // "moves to the Data tab before the report saves" is a temporal clause, not
    // a positional reorder. A deterministic failure here would halt the phase on
    // a perfectly good plan — the expensive direction to be wrong in.
    const md = planWith(
      ['| DSH_Single | single-column grid | tests |', 'Fixture: DSH_Single', 'Provides fixture capabilities: column-axis; axis-cardinality=1'].join('\n'),
      'DSH_Single',
      'The dialog closes and the user moves to the Data tab before the report saves',
    )
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('does not fail an assertion that the reorder affordance is ABSENT', () => {
    // "Reordering is disabled" asserts something about the control, not about a
    // resulting order — it is a legitimate scenario on a narrow fixture, and is
    // in fact exactly the kind of boundary coverage a one-column fixture exists
    // for. Only a claim about a resulting ORDER can be vacuous.
    const md = planWith(
      ['| DSH_Single | single-column grid | tests |', 'Fixture: DSH_Single', 'Provides fixture capabilities: column-axis; axis-cardinality=1'].join('\n'),
      'DSH_Single',
      'Reordering is disabled for this grid',
    )
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('still fails a genuine reorder assertion that merely mentions an unrelated negative', () => {
    const md = planWith(
      ['| DSH_Single | single-column grid | tests |', 'Fixture: DSH_Single', 'Provides fixture capabilities: column-axis; axis-cardinality=1'].join('\n'),
      'DSH_Single',
      'The columns are reordered to C, A, B',
    )
    expect(lintVacuousAssertions(md).ok).toBe(false)
  })

  it('matches a swap assertion', () => {
    const md = planWith(
      ['| DSH_Single | single-column grid | tests |', 'Fixture: DSH_Single', 'Provides fixture capabilities: column-axis; axis-cardinality=1'].join('\n'),
      'DSH_Single',
      'Rows A and B are swapped',
    )
    expect(lintVacuousAssertions(md).ok).toBe(false)
  })

  it('scans only leaf expected-outcome lines — a keyword in an action step is not an assertion', () => {
    const md = `
${PRE_REQUISITES_HEADER}
| DSH_Single | single-column grid | tests |
Fixture: DSH_Single
Provides fixture capabilities: column-axis; axis-cardinality=1

- EndToEnd
    * <P1> Column ordering on DSH_Single
        - Open DSH_Single
            - Drag the column to reorder it
                - A validation message appears
`
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  // Review findings: the module claimed to scan only "expected-outcome" leaves,
  // but four other line shapes qualified as leaves and were quoted back to the
  // author as assertions. Each of these hard-failed the phase.
  const NARROW_FIXTURE = ['| DSH_Single | single-column grid | tests |', 'Fixture: DSH_Single', 'Provides fixture capabilities: column-axis; axis-cardinality=1'].join('\n')

  it('does not read an "Iterates:" declaration line as an assertion', () => {
    const md = `
${PRE_REQUISITES_HEADER}
${NARROW_FIXTURE}

- EndToEnd
    - Sub
        * <P1> Column behaviour on DSH_Single
            - Iterates: column-operation = reorder; swap; hide
            - Open DSH_Single
                - Inspect the column menu
                    - The menu lists the available operations
`
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('does not read an "Applies to:" matrix line as an assertion', () => {
    const md = `
${PRE_REQUISITES_HEADER}
${NARROW_FIXTURE}

- EndToEnd
    - Sub
        * <P1> Column behaviour on DSH_Single
            - Applies to: Library-Reorder-Panel/authoring
            - Open DSH_Single
                - Inspect the column menu
                    - The menu renders
`
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('does not attribute a following subcategory heading to the preceding scenario', () => {
    // scenarioBlocks only closes a block on a column-0 bullet, so an indent-4
    // subcategory heading bleeds into the previous scenario's block. This
    // reproduced against the real BCIN-8337 golden, quoting a heading as an
    // assertion and naming the wrong scenario.
    const md = `
${PRE_REQUISITES_HEADER}
${NARROW_FIXTURE}

- EndToEnd
    - Checkbox default and persistence
        * <P1> Checkbox persists on DSH_Single
            - Open DSH_Single
                - Toggle the checkbox
                    - The checkbox stays checked
    - Sort-key encoding and grid reorder
        * <P1> Something else entirely
            - Open DSH_Single
                - Do a thing
                    - A thing happens
`
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('does not read a trailing action step directly under the scenario as an assertion', () => {
    const md = `
${PRE_REQUISITES_HEADER}
${NARROW_FIXTURE}

- EndToEnd
    - Sub
        * <P1> Column behaviour on DSH_Single
            - From Common Setup CS-1, open DSH_Single and drag the column to reorder it
`
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('is inert on a plan with no capability annotations at all (backward compatible)', () => {
    const md = `
## Pre-Requisites

### Test Fixtures
| Name | Shape | Purpose |
| --- | --- | --- |
| DSH_BasicGrid | grid | tests |

- EndToEnd
    * <P1> Reorder columns on DSH_BasicGrid
        - Open DSH_BasicGrid
            - Drag the last column to the front
                - The columns are reordered to C, A, B
`
    expect(lintVacuousAssertions(md)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('pins the bounded assertion keyword class', () => {
    expect(VACUITY_ASSERTION_PATTERNS.map((entry) => entry.id)).toEqual(['reorder', 'move-before', 'move-after', 'swap'])
  })
})

describe('buildVacuityLintCheck (zero-or-one runValidations entry)', () => {
  it('appends zero checks for a plan with no capability annotations', () => {
    const md = `
## Pre-Requisites

- EndToEnd
    * <P1> Reorder columns
        - Open the dashboard
            - Drag a column
                - The columns are reordered
`
    expect(buildVacuityLintCheck('phase6 fixture vacuity lint', md, { run: {}, phaseId: 'phase6' })).toEqual([])
  })

  it('appends exactly one check entry carrying the label and advisoryContext when annotations are present', () => {
    const md = planWith(
      ['| DSH_Pair | two-column grid | tests |', 'Fixture: DSH_Pair', 'Provides fixture capabilities: column-axis; axis-cardinality=2'].join('\n'),
      'DSH_Pair',
    )
    const advisoryContext = { run: {}, phaseId: 'phase6' }
    const checks = buildVacuityLintCheck('phase6 fixture vacuity lint', md, advisoryContext)
    expect(checks).toHaveLength(1)
    expect(checks[0].label).toBe('phase6 fixture vacuity lint')
    expect(checks[0].advisoryContext).toBe(advisoryContext)
    expect(checks[0].result).toEqual({ ok: true, failures: [], warnings: [] })
  })
})
