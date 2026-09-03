import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { projectFromPlan } from '../../lib/automationRequirements/projectFromPlan.mjs'
import { validateAutomationRequirements } from '../../lib/automationRequirements/validate.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const NEUTRAL = readFileSync(join(FIXTURES, 'neutral-catalog.md'), 'utf8')
const FEATURE = 'FEAT-1'
const TEST_REGISTRY = Object.freeze([
  Object.freeze({ token: 'Library-Report', modes: Object.freeze(['authoring', 'consumption']) }),
  Object.freeze({ token: 'Workstation-Report', modes: Object.freeze(['authoring']) }),
])

const projected = (planText = NEUTRAL, featureId = FEATURE) => (
  projectFromPlan({ featureId, planText })
)

const validate = (sidecar, planText = NEUTRAL, featureId = FEATURE) => (
  validateAutomationRequirements(sidecar, { planText, featureId, registry: TEST_REGISTRY })
)

const patchRequirement = (sidecar, index, patch) => ({
  ...sidecar,
  requirements: sidecar.requirements.map((row, i) => (i === index ? { ...row, ...patch } : row)),
})

const failMessages = (sidecar, planText, featureId) => validate(sidecar, planText, featureId).failures

describe('validateAutomationRequirements', () => {
  it('accepts a sidecar projected from the reviewed plan', () => {
    expect(validate(projected())).toEqual({ ok: true, failures: [] })
  })

  it('rejects a version other than v2', () => {
    const result = validate({ ...projected(), version: 'qa-automation-requirements/v0' })
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/version/)
  })

  it('rejects extra or missing top-level keys', () => {
    const extra = validate({ ...projected(), extra: true })
    const missing = validate({ version: projected().version, feature_id: FEATURE, plan_sha256: projected().plan_sha256 })
    expect(extra.ok).toBe(false)
    expect(extra.failures.join('\n')).toMatch(/unknown key "extra"/)
    expect(missing.ok).toBe(false)
    expect(missing.failures.join('\n')).toMatch(/missing key "requirements"/)
  })

  it('rejects an extra unknown key on a requirement', () => {
    const result = validate(patchRequirement(projected(), 0, { extra: true }))
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/unknown key "extra"/)
  })

  it('rejects an empty or mismatched feature_id', () => {
    const empty = validate({ ...projected(), feature_id: '  ' })
    const mismatch = validate(projected(), NEUTRAL, 'FEAT-OTHER')
    expect(empty.ok).toBe(false)
    expect(mismatch.ok).toBe(false)
    expect(empty.failures.join('\n')).toMatch(/feature_id/)
    expect(mismatch.failures.join('\n')).toMatch(/feature_id/)
  })

  it('rejects a plan_sha256 that is not the digest of the exact plan bytes', () => {
    const result = validate({ ...projected(), plan_sha256: '0'.repeat(64) })
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/plan_sha256/)
  })

  it('rejects a non-array requirements field', () => {
    const result = validate({ ...projected(), requirements: null })
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/requirements/)
  })

  it('rejects duplicate requirement ids', () => {
    const sidecar = projected()
    const result = validate(patchRequirement(sidecar, 1, { id: sidecar.requirements[0].id }))
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/duplicate/)
  })

  it('rejects a sidecar that omits an executable scenario', () => {
    const sidecar = projected()
    const result = validate({ ...sidecar, requirements: sidecar.requirements.slice(0, 1) })
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/scenario-02|Stamp contract remains compatible/)
  })

  it('rejects a requirement for a scenario that is not executable', () => {
    const sidecar = projected()
    const extra = {
      ...sidecar.requirements[0],
      id: 'req_aaaaaaaa',
      source: {
        ...sidecar.requirements[0].source,
        scenario_id: 'scenario-99',
        title: 'Invented extra',
      },
    }
    const result = validate({ ...sidecar, requirements: [...sidecar.requirements, extra] })
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/scenario-99|not executable/)
  })

  it('rejects an id that is not req_<8 hex>', () => {
    const result = validate(patchRequirement(projected(), 0, { id: 'requirement-1' }))
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/req_/)
  })

  it('rejects empty action or empty expected on any step', () => {
    const emptyAction = patchRequirement(projected(), 0, {
      steps: [{ action: '  ', expected: 'The stamp is a valid timestamp' }],
    })
    const emptyExpected = patchRequirement(projected(), 0, {
      steps: [{ action: 'Open the item the first time', expected: '' }],
    })
    expect(validate(emptyAction).ok).toBe(false)
    expect(validate(emptyExpected).ok).toBe(false)
    expect(failMessages(emptyAction).join('\n')).toMatch(/action/)
    expect(failMessages(emptyExpected).join('\n')).toMatch(/expected/)
  })

  it('rejects an e2e_candidate with zero paired steps', () => {
    const result = validate(patchRequirement(projected(), 0, { steps: [] }))
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/paired/)
  })

  it('rejects a purpose-only Library scenario projected from the plan', () => {
    const planText = `FEAT-1 Purpose only

- Catalog
    - Open
        * <P1> Purpose-looking open
            - Applies to: Library-Report/consumption
                - Open the item
`
    const result = validate(projected(planText), planText)
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/paired/)
  })

  it('rejects an unregistered Library alias surface', () => {
    const planText = `FEAT-1 Alias

- Catalog
    - Open
        * <P1> First open on an aliased surface
            - Applies to: Library 26.09/consumption
                - Open the item the first time
                    - The stamp is a valid timestamp
`
    const result = validate(projected(planText), planText)
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/Library 26\.09/)
  })

  it('rejects a Library target whose mode is empty, an em dash, or a compound phrase', () => {
    const dashPlan = `FEAT-1 Dash mode

- Catalog
    - Open
        * <P1> First open with a missing mode
            - Applies to: Library-Report/—
                - Open the item the first time
                    - The stamp is a valid timestamp
`
    const missingPlan = `FEAT-1 Missing mode

- Catalog
    - Open
        * <P1> First open without a mode
            - Applies to: Library-Report
                - Open the item the first time
                    - The stamp is a valid timestamp
`
    const compound = patchRequirement(projected(), 0, {
      targets: [{ surface: 'Library-Report', mode: 'authoring or consumption' }],
    })
    expect(validate(projected(dashPlan), dashPlan).ok).toBe(false)
    expect(validate(projected(missingPlan), missingPlan).ok).toBe(false)
    expect(validate(compound).ok).toBe(false)
  })

  it('rejects a disposition kind outside the schema and empty evidence', () => {
    const badKind = patchRequirement(projected(), 0, {
      disposition: { kind: 'skip', evidence: ['qa_plan_final.md#scenario-01'] },
    })
    const emptyEvidence = patchRequirement(projected(), 0, {
      disposition: { kind: 'e2e_candidate', evidence: ['  '] },
    })
    expect(validate(badKind).ok).toBe(false)
    expect(validate(emptyEvidence).ok).toBe(false)
    expect(failMessages(badKind).join('\n')).toMatch(/kind/)
    expect(failMessages(emptyEvidence).join('\n')).toMatch(/evidence/)
  })

  it('accepts a constructed deferred row when evidence is present', () => {
    const sidecar = projected()
    const deferred = {
      ...sidecar,
      requirements: sidecar.requirements.map((row, index) => (
        index === 1
          ? {
              ...row,
              disposition: { kind: 'deferred', evidence: ['waiting on a deterministic fixture'] },
            }
          : row
      )),
    }
    expect(validate(deferred)).toEqual({ ok: true, failures: [] })
  })

  it('rejects duplicate source scenario_ids', () => {
    const sidecar = projected()
    const result = validate(patchRequirement(sidecar, 1, {
      source: { ...sidecar.requirements[1].source, scenario_id: sidecar.requirements[0].source.scenario_id },
    }))
    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/scenario_id/)
  })
})
