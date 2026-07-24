import { describe, it, expect } from 'vitest'
import { validateFixtureCompatibility } from '../lib/reviewContracts/fixtureCompatibilityContract.mjs'
import { lintVacuousAssertions } from '../lib/reviewContracts/fixtureVacuityContract.mjs'
import { validatePreRequisites } from '../lib/qaPlanGrammar/preRequisitesValidator.mjs'
import { parseQaPlan } from '../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { isCapabilityAnnotationLine } from '../../../../lib/fixture-capabilities.mjs'

// Checklist 4, Task 7: the cross-skill proof. ONE synthetic annotated plan
// flows through BOTH skills — qa-plan-orchestrator validates it, qa-browser-test
// parses it for execution — and the two agree because they share exactly one
// grammar (lib/fixture-capabilities.mjs). Nothing here reads a golden; the plan
// below is synthetic and follows the real 4-space nesting shape.

const ANNOTATED_PLAN = [
  '# Feature QA Plan — BCIN-SYNTH',
  '',
  '## Pre-Requisites',
  '',
  '### Test Reports',
  '',
  '| Fixture Name | Shape Description | Purpose |',
  '| --- | --- | --- |',
  '| RPT_WideGrid | A saved report whose grid carries four metric columns | Column reordering coverage |',
  'Fixture: RPT_WideGrid',
  'Provides fixture capabilities: column-axis; axis-cardinality=4',
  '| RPT_SingleColumn | A saved report whose grid carries exactly one metric column | Negative/boundary coverage |',
  'Fixture: RPT_SingleColumn',
  'Provides fixture capabilities: column-axis; axis-cardinality=1',
  '',
  '- EndToEnd',
  '    - Column reordering journeys',
  '        * <P1> [AC1] Reorder columns on RPT_WideGrid',
  '            - Requires fixture capabilities: column-axis; axis-cardinality>=2',
  '            - Applies to: Library-Report/authoring',
  '                - Open RPT_WideGrid in report editing mode',
  '                    - Drag the fourth column ahead of the first',
  '                        - The columns are reordered to D, A, B, C',
].join('\n')

// Rebind the scenario onto a different declared fixture WITHOUT touching the
// ## Pre-Requisites declarations — a blind replaceAll would rewrite the
// RPT_WideGrid declaration too, merging both fixtures' Provides under one name.
function rebindScenarioTo(fixtureName) {
  const lines = ANNOTATED_PLAN.split('\n')
  const bodyStart = lines.indexOf('- EndToEnd')
  return [
    ...lines.slice(0, bodyStart),
    ...lines.slice(bodyStart).map((line) => line.replaceAll('RPT_WideGrid', fixtureName)),
  ].join('\n')
}

// Every step-bearing string the execution side would hand to a browser agent.
function allStepText(scenarios) {
  return scenarios.flatMap((scenario) =>
    (scenario.steps || []).flatMap((step) => [step.action, ...(step.expected || [])].filter(Boolean)),
  )
}

describe('fixture capability grammar — cross-skill integration', () => {
  it('derives an identical fixture→provides map on both sides of the skill boundary', () => {
    const orchestratorFixtures = validatePreRequisites(ANNOTATED_PLAN).fixtures
    const browserTestFixtures = parseQaPlan(ANNOTATED_PLAN).fixtures

    // Not merely "both non-empty" — byte-equal, because both parse through the
    // one shared grammar. A divergent copy in either skill breaks this.
    expect(orchestratorFixtures).toEqual(browserTestFixtures)
    expect(Object.keys(orchestratorFixtures).sort()).toEqual(['RPT_SingleColumn', 'RPT_WideGrid'])
    expect(orchestratorFixtures.RPT_WideGrid.provides).toEqual([
      { token: 'column-axis' },
      { token: 'axis-cardinality', value: 4 },
    ])
  })

  it('passes both orchestrator gates on the well-formed annotated plan', () => {
    expect(validateFixtureCompatibility(ANNOTATED_PLAN)).toEqual({ ok: true, failures: [], warnings: [] })
    expect(lintVacuousAssertions(ANNOTATED_PLAN)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('never lets a capability annotation reach qa-browser-test as an executable step', () => {
    const { scenarios } = parseQaPlan(ANNOTATED_PLAN)
    expect(scenarios).toHaveLength(1)
    const stepText = allStepText(scenarios)
    expect(stepText.length).toBeGreaterThan(0)
    expect(stepText.filter((text) => isCapabilityAnnotationLine(text))).toEqual([])
    expect(stepText.some((text) => text.includes('Requires fixture capabilities'))).toBe(false)
  })

  it('fails the compatibility gate when the scenario binds only the under-provisioned fixture', () => {
    const result = validateFixtureCompatibility(rebindScenarioTo('RPT_SingleColumn'))
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('RPT_SingleColumn [axis-cardinality(below)]')
  })

  it('fails the vacuity lint when the reorder assertion binds only a single-column fixture', () => {
    // Drop the Requires line so the compatibility gate stays silent and the
    // vacuity lint is provably the gate that catches it.
    const vacuous = rebindScenarioTo('RPT_SingleColumn')
      .split('\n')
      .filter((line) => !line.includes('Requires fixture capabilities'))
      .join('\n')
    expect(validateFixtureCompatibility(vacuous)).toEqual({ ok: true, failures: [], warnings: [] })
    const result = lintVacuousAssertions(vacuous)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toContain('RPT_SingleColumn (axis-cardinality=1)')
  })
})
