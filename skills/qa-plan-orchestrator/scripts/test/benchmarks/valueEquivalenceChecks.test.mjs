// Task 4B benchmark extension: value-equivalence assertions over frozen plan
// snapshots. EXECUTED-value semantics per the Task 4B drafting contract: each
// `Iterates:` line executes exactly ONE value — its FIRST — while trailing
// members are visible equivalence claims riding the representative's line.
import { describe, it, expect } from 'vitest'
import { parsePlan } from '../../../benchmarks/defect-recall/lib/planParser.mjs'
import {
  executedAxisValues,
  maxExecutedValuesPerAxis,
  unauthorableExecutedUnits,
  recomputedAmplification,
  evaluateValueEquivalence,
} from '../../../benchmarks/defect-recall/lib/valueEquivalenceChecks.mjs'

const PLAN = `# Feature QA Plan — TEST-2

- Core Functional Flows
    - Data types
        * <P1> Column metric sort representative with collapsed claims
            - Applies to: Library-Report/authoring
            - Iterates: metric-data-type-columns = Integer; Long; Big Decimal
                - Apply the sort on the Integer representative
                    - Rows reorder by the metric value
        * <P1> Column metric sort DateTime promoted with zero-falsy boundary
            - Iterates: metric-data-type-columns = DateTime
                - Add a day date element to the report filter, apply, and execute the report
                    - The DateTime value survives the zero falsy midnight boundary without error
        * <P2> Row metric sort representative
            - Iterates: metric-data-type-rows = Integer
                - Apply the sort
                    - Rows reorder
        * <P2> Unauthorable type scheduled directly (violation)
            - Iterates: metric-data-type-rows = Long
                - Apply the sort on the Long metric
                    - Rows reorder
- Out of Scope / Assumptions
    - Excluded
        * <P3> Excluded HTML iteration never counts
            - Iterates: metric-data-type-columns = HTML
                - Not executed
                    - Not executed
`

const parsed = parsePlan(PLAN)

describe('planParser Iterates extraction (additive)', () => {
  it('extracts dimension + values per Iterates line', () => {
    const [first] = parsed.scenarios
    expect(first.iterates).toEqual([
      { dimension: 'metric-data-type-columns', values: ['Integer', 'Long', 'Big Decimal'] },
    ])
  })
})

describe('executed-value projections', () => {
  it('counts only the FIRST value of each executable Iterates line per axis', () => {
    const usage = executedAxisValues(parsed.scenarios, 'metric-data-type')
    expect(usage).toEqual([
      { axis: 'metric-data-type-columns', values: ['DateTime', 'Integer'] },
      { axis: 'metric-data-type-rows', values: ['Integer', 'Long'] },
    ])
    expect(maxExecutedValuesPerAxis(parsed.scenarios, 'metric-data-type')).toBe(2)
  })

  it('flags an executed unit for a Library-unauthorable value but not a trailing claim', () => {
    const units = unauthorableExecutedUnits(parsed.scenarios, 'metric-data-type', ['Long', 'Big Decimal', 'HTML'])
    expect(units).toEqual([
      { scenario: 'Unauthorable type scheduled directly (violation)', axis: 'metric-data-type-rows', value: 'Long' },
    ])
  })

  it('recomputes initial amplification as executed units over executable scenarios', () => {
    // 4 executable scenarios, one Iterates line each -> 4 units / 4 checks = 1.
    expect(recomputedAmplification(parsed.scenarios)).toEqual({ units: 4, checks: 4, initial: 1 })
    expect(recomputedAmplification([])).toBe(null)
  })
})

describe('evaluateValueEquivalence aggregation', () => {
  const config = {
    data_type_dimension_prefix: 'metric-data-type',
    library_unauthorable_values: ['Long'],
    direct_value_scenarios: [{
      id: 'datetime-zero-falsy-filter-execute',
      required_concepts: {
        precondition: [['day date element', 'day attribute', 'date attribute']],
        transition: [['report filter', 'add to filter'], ['apply']],
        execution: [['execute']],
        value: [['datetime']],
        boundary: [['zero falsy', 'midnight']],
      },
    }],
  }

  it('aggregates the worst trial and evaluates direct value scenarios per trial', () => {
    const result = evaluateValueEquivalence({
      trials: [{ id: 'trial-1', scenarios: parsed.scenarios }],
      config,
    })
    expect(result.maxExecutedValuesPerAxis).toBe(2)
    expect(result.unauthorableUnits).toHaveLength(1)
    expect(result.recomputedInitialAmplification).toBe(1)
    expect(result.directChecks).toEqual([
      {
        id: 'datetime-zero-falsy-filter-execute',
        covered: true,
        perTrial: [{
          trial: 'trial-1',
          covered: true,
          by: 'Column metric sort DateTime promoted with zero-falsy boundary',
          missing: [],
        }],
      },
    ])
  })

  it('reports missing concepts when no scenario carries the full chain', () => {
    const result = evaluateValueEquivalence({
      trials: [{ id: 'trial-1', scenarios: parsed.scenarios.slice(0, 1) }],
      config,
    })
    expect(result.directChecks[0].covered).toBe(false)
    expect(result.directChecks[0].perTrial[0].missing.length).toBeGreaterThan(0)
  })
})

// Minor 3 (review round 1): a degenerate config (zero trial snapshots, or a
// missing dimension prefix) must read as "not evaluated" (null -> n/a + FAIL
// in reportFormat.mjs), never as [] (zero violations -> reads as PASS). This
// matches every other row's fail-closed invariant.
describe('evaluateValueEquivalence fail-closed on degenerate configs (Minor 3)', () => {
  it('returns null unauthorableUnits (not []) when zero trial snapshots were evaluated', () => {
    const result = evaluateValueEquivalence({
      trials: [],
      config: { data_type_dimension_prefix: 'metric-data-type', library_unauthorable_values: ['Long'] },
    })
    expect(result.unauthorableUnits).toBe(null)
  })

  it('returns null unauthorableUnits (not []) when the dimension prefix is not configured', () => {
    const result = evaluateValueEquivalence({
      trials: [{ id: 'trial-1', scenarios: parsed.scenarios }],
      config: { library_unauthorable_values: ['Long'] },
    })
    expect(result.unauthorableUnits).toBe(null)
  })

  it('still returns [] (evaluated, zero violations) when trials and prefix are both present', () => {
    const result = evaluateValueEquivalence({
      trials: [{ id: 'trial-1', scenarios: parsed.scenarios }],
      config: { data_type_dimension_prefix: 'metric-data-type', library_unauthorable_values: ['Nonexistent'] },
    })
    expect(result.unauthorableUnits).toEqual([])
  })
})
