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

const PRE_REQUISITES_HEADER = [
  '# Feature QA Plan — BCIN-SYNTH',
  '',
  '## Pre-Requisites',
  '',
  '### Test Reports',
  '',
  '| Fixture Name | Shape Description | Purpose |',
  '| --- | --- | --- |',
].join('\n')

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
// `expected` is a STRING, not an array — spreading it yielded one character per
// entry, so the original assertion compared annotation text against single
// characters and could never fail.
function allStepText(scenarios) {
  return scenarios.flatMap((scenario) =>
    (scenario.steps || []).flatMap((step) => [step.action, step.expected].filter(Boolean)),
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

  it('keeps annotations out of the step stream wherever in the scenario they are written', () => {
    // The lift loop only consumed a CONTIGUOUS LEADING run of level-3 lines, so
    // an annotation written after a real step — or a Fixture:/Provides: line
    // inside a scenario, which had no lift path at all — became an executable
    // step handed to a browser agent.
    const md = `
${PRE_REQUISITES_HEADER}
| RPT_Wide | four metric columns | tests |
Fixture: RPT_Wide
Provides fixture capabilities: column-axis; axis-cardinality=4

- EndToEnd
    - Column reordering journeys
        * <P1> [AC1] Reorder columns on RPT_Wide
            - Applies to: Library-Report/authoring
            - Requires fixture capabilities: column-axis; axis-cardinality>=2
            - Open RPT_Wide in report editing mode
            - Requires fixture capabilities: row-axis
            - Fixture: RPT_Wide
            - Provides fixture capabilities: column-axis; axis-cardinality=4
                - Drag the fourth column ahead of the first
                    - The columns are reordered to D, A, B, C
`
    const { scenarios } = parseQaPlan(md)
    const stepText = allStepText(scenarios)
    expect(stepText.length).toBeGreaterThan(0)
    expect(stepText.filter((text) => isCapabilityAnnotationLine(text))).toEqual([])
    // The stray requirement is folded into the scenario's metadata, not lost.
    expect(scenarios[0].requires_capabilities.map((r) => r.token)).toContain('row-axis')
  })

  it('agrees across the skill boundary on the bulleted annotation shape too', () => {
    // qa-browser-test was taught to accept column-0 bulleted annotations; the
    // orchestrator's Pre-Requisites section terminator used to cut the section
    // at the first such bullet, so the two skills disagreed about the plan's
    // fixtures and the gate hard-failed a correct plan.
    const md = `
${PRE_REQUISITES_HEADER}
| RPT_Wide | four metric columns | tests |
- Fixture: RPT_Wide
- Provides fixture capabilities: column-axis; axis-cardinality=4

- EndToEnd
    - Column reordering journeys
        * <P1> [AC1] Reorder columns on RPT_Wide
            - Requires fixture capabilities: column-axis; axis-cardinality>=2
            - Open RPT_Wide in report editing mode
                - Drag the fourth column ahead of the first
                    - The columns are reordered to D, A, B, C
`
    expect(validatePreRequisites(md).fixtures).toEqual(parseQaPlan(md).fixtures)
    expect(validateFixtureCompatibility(md)).toEqual({ ok: true, failures: [], warnings: [] })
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
