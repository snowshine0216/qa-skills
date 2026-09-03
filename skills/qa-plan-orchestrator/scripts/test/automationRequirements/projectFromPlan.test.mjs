import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { executionScenariosFromPlan } from '../../lib/execution/executionPlanProjection.mjs'
import { semanticIdFor } from '../../lib/risk/semanticId.mjs'
import {
  AUTOMATION_REQUIREMENTS_VERSION,
  TOP_LEVEL_KEYS,
  extraOrMissingKeys,
  planSha256,
} from '../../lib/automationRequirements/schema.mjs'
import { projectFromPlan } from '../../lib/automationRequirements/projectFromPlan.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const readFixture = (name) => readFileSync(join(FIXTURES, name), 'utf8')
const trimmed = (value) => String(value ?? '').trim()
const paired = (step) => trimmed(step?.action) !== '' && trimmed(step?.expected) !== ''

describe('projectFromPlan', () => {
  it('emits a hash-bound empty sidecar for a plan with no executable scenarios', () => {
    const planText = 'FEAT-1 empty plan\n'
    const sidecar = projectFromPlan({ featureId: 'FEAT-1', planText })
    expect(extraOrMissingKeys(sidecar, TOP_LEVEL_KEYS)).toEqual({ extra: [], missing: [] })
    expect(sidecar).toEqual({
      version: AUTOMATION_REQUIREMENTS_VERSION,
      feature_id: 'FEAT-1',
      plan_sha256: planSha256(planText),
      clarification_sha256: sidecar.clarification_sha256,
      requirements: [],
    })
    expect(sidecar.clarification_sha256).toMatch(/^[0-9a-f]{64}$/)
  })

  it('preserves every executable scenario and paired step from the neutral catalog', () => {
    const planText = readFixture('neutral-catalog.md')
    const scenarios = executionScenariosFromPlan(planText)
    const sidecar = projectFromPlan({ featureId: 'FEAT-1', planText })

    expect(sidecar.plan_sha256).toBe(planSha256(planText))
    expect(sidecar.requirements.map((row) => row.source.title)).toEqual([
      'First open shows a stamp',
      'Stamp contract remains compatible through the API',
    ])
    expect(sidecar.requirements).toHaveLength(scenarios.length)
    sidecar.requirements.forEach((row, index) => {
      const scenario = scenarios[index]
      expect(row.source.scenario_id).toBe(scenario.id)
      expect(row.source.title).toBe(scenario.title)
      expect(row.id).toBe(semanticIdFor('req', {
        feature_id: 'FEAT-1',
        scenario_id: scenario.id,
        title: scenario.title,
      }))
      expect(row.steps).toEqual(scenario.steps.filter(paired).map((step) => ({
        action: trimmed(step.action),
        expected: trimmed(step.expected),
        claim_keys: [],
      })))
      expect(row.steps.length).toBeGreaterThan(0)
    })
  })

  it('excludes out-of-scope stubs even when they have an execution shape', () => {
    const sidecar = projectFromPlan({
      featureId: 'FEAT-1',
      planText: readFixture('neutral-catalog.md'),
    })
    expect(sidecar.requirements.map((row) => row.source.title)).not.toContain(
      'GitHub alias is not an executable scenario',
    )
  })

  it('assigns Library browser scenarios e2e_candidate and API scenarios lower_level', () => {
    const sidecar = projectFromPlan({
      featureId: 'FEAT-1',
      planText: readFixture('neutral-catalog.md'),
    })
    const [libraryRow, apiRow] = sidecar.requirements
    expect(libraryRow.targets).toEqual([{ surface: 'Library-Report', mode: 'consumption' }])
    expect(libraryRow.disposition.kind).toBe('e2e_candidate')
    expect(libraryRow.disposition.evidence).toContain('qa_plan_final.md#scenario-01')
    expect(libraryRow.source.references).toContain('qa_plan_final.md#scenario-01')
    expect(libraryRow.source.references).toContain('risk_7e3f2a1c')
    expect(libraryRow.fixture_refs).toEqual(expect.arrayContaining(['FX_CatalogStamp', 'stamp-visible']))
    expect(apiRow.disposition.kind).toBe('lower_level')
    expect(apiRow.disposition.evidence.join(' ')).toMatch(/api/i)
  })

  it('keeps e2e_candidate when any target is a Library browser surface', () => {
    const planText = `FEAT-1 Mixed surfaces

- Catalog
    - Open
        * <P1> Stamp on Library even when a desktop coordinate is also listed
            - Applies to: Workstation-Report/authoring; Library-Report/consumption
                - Open the catalog item
                    - The stamp is a valid timestamp
`
    const sidecar = projectFromPlan({ featureId: 'FEAT-1', planText })
    expect(sidecar.requirements[0].disposition.kind).toBe('e2e_candidate')
    expect(sidecar.requirements[0].targets).toEqual([
      { surface: 'Workstation-Report', mode: 'authoring' },
      { surface: 'Library-Report', mode: 'consumption' },
    ])
  })

  it('does not emit e2e_candidate for a non-Library executable surface', () => {
    const planText = `FEAT-1 Desktop plan

- Desktop
    - Native editor
        * <P1> Edit the catalog item on the desktop client
            - Applies to: Workstation-Report/authoring
                - Open the catalog item
                    - The editor shows the saved stamp
`
    const sidecar = projectFromPlan({ featureId: 'FEAT-1', planText })
    expect(sidecar.requirements).toHaveLength(1)
    expect(sidecar.requirements[0].disposition.kind).toBe('lower_level')
    expect(sidecar.requirements[0].disposition.evidence.join(' ')).toMatch(/Workstation-Report|workstation_native_editor/)
  })

  it('omits unpaired declaration rows and still emits a requirement for purpose-only scenarios', () => {
    const planText = `FEAT-1 Unpaired

- Catalog
    - Open
        * <P1> Purpose-looking open
            - Applies to: Library-Report/consumption
                - Open the item
`
    const sidecar = projectFromPlan({ featureId: 'FEAT-1', planText })
    expect(sidecar.requirements).toHaveLength(1)
    expect(sidecar.requirements[0].source.title).toBe('Purpose-looking open')
    expect(sidecar.requirements[0].steps).toEqual([])
  })

  it('copies Iterates declarations as dimension/values without inventing values', () => {
    const planText = `FEAT-1 Iterates

- Catalog
    - Open
        * <P1> Stamp across catalog sizes
            - Applies to: Library-Report/consumption
            - Iterates: catalog-size = small; large
                - Open the catalog item
                    - The stamp is a valid timestamp
`
    const sidecar = projectFromPlan({ featureId: 'FEAT-1', planText })
    expect(sidecar.requirements[0].iterates).toEqual([
      { dimension: 'catalog-size', values: ['small', 'large'] },
    ])
  })

  it('assigns e2e_candidate with Library-Report/consumption when Risk refs precedes Applies to', () => {
    const planText = `FEAT-1 Declaration order

- Cat
    - Sub
        * <P0> First Library open of a grid report
            - Risk refs: RISK-001
            - Applies to: Library-Report/consumption
            - Iterates: incremental-action = first open
            - From Common Setup CS-1
                - Last Updated is a formatted date
`
    const sidecar = projectFromPlan({ featureId: 'FEAT-1', planText })
    expect(sidecar.requirements).toHaveLength(1)
    expect(sidecar.requirements[0].targets).toEqual([
      { surface: 'Library-Report', mode: 'consumption' },
    ])
    expect(sidecar.requirements[0].disposition.kind).toBe('e2e_candidate')
    expect(sidecar.requirements[0].disposition.kind).not.toBe('lower_level')
  })

  it('does not mutate the input arguments', () => {
    const planText = readFixture('neutral-catalog.md')
    const args = Object.freeze({ featureId: 'FEAT-1', planText })
    const sidecar = projectFromPlan(args)
    expect(args.featureId).toBe('FEAT-1')
    expect(sidecar.feature_id).toBe('FEAT-1')
  })
})
