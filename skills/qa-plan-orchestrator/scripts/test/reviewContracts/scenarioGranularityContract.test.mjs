import { describe, it, expect } from 'vitest'
import { validateScenarioGranularity } from '../../lib/reviewContracts/scenarioGranularityContract.mjs'

// Focused unit tests for the scenario-granularity contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 129-line validateScenarioGranularity).
// Imported from physical home, not the facade.

const SCENARIO_UNITS = [
  '## Scenario Units',
  '| S1 | F1 | Title | Trigger | Outcome | Section | P1 | Src | must_stand_alone |',
].join('\n')

const LEDGER_STANDALONE = [
  '## Scenario Mapping Table',
  '| S1 | Sec | My Scenario | standalone | mapped |',
].join('\n')

const DRAFT = '* <P1> My Scenario\n  - Expected: works\n'

describe('validateScenarioGranularity — must_stand_alone units', () => {
  it('passes when a must_stand_alone unit has a standalone mapping with a matching draft block', () => {
    const result = validateScenarioGranularity(SCENARIO_UNITS, LEDGER_STANDALONE, DRAFT)
    expect(result.ok).toBe(true)
  })

  it('fails when a must_stand_alone unit has no mapping row at all', () => {
    const emptyLedger = '## Scenario Mapping Table\n'
    const result = validateScenarioGranularity(SCENARIO_UNITS, emptyLedger, DRAFT)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('Missing standalone mapping'))).toBe(true)
  })

  it('fails when a must_stand_alone unit is merged with another scenario id', () => {
    const mergedLedger = [
      '## Scenario Mapping Table',
      '| S1, S2 | Sec | My Scenario | standalone | mapped |',
    ].join('\n')
    const result = validateScenarioGranularity(SCENARIO_UNITS, mergedLedger, DRAFT)
    expect(result.failures.some((f) => f.includes('is merged with other scenario ids'))).toBe(true)
  })
})

describe('validateScenarioGranularity — required rewrite requests', () => {
  const REWRITE_REQUESTS = [
    '## Rewrite Requests',
    '| R1 | S1 | split_required | split it | required |',
  ].join('\n')

  it('fails when a required rewrite request has no matching review-delta row', () => {
    const result = validateScenarioGranularity(SCENARIO_UNITS, LEDGER_STANDALONE, DRAFT, REWRITE_REQUESTS, '')
    expect(result.failures.some((f) => f.includes('Missing review-delta row for required rewrite request: R1'))).toBe(true)
  })

  it('flags a split_required request whose title never changed', () => {
    const reviewDelta = [
      '## Blocking Findings Resolution',
      '| R1 | My Scenario | My Scenario | tweaked wording | resolved |',
    ].join('\n')
    const result = validateScenarioGranularity(SCENARIO_UNITS, LEDGER_STANDALONE, DRAFT, REWRITE_REQUESTS, reviewDelta)
    expect(result.failures.some((f) => f.includes('did not rename or split the affected scenario titles'))).toBe(true)
  })
})
