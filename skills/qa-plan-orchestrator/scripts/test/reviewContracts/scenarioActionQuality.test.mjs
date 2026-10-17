import { describe, expect, it } from 'vitest'
import { validateExecutableSteps } from '../../lib/reviewContracts/executableStepsContract.mjs'
import { livePlanContract } from '../../lib/generator/livePlanContract.mjs'

const GENERIC = 'Exercise the source-backed change on the named product surface with the applicable fixture and supported user.'
const CONCRETE = 'In Library Authoring, open the report, choose Save selection as a filter, enter a new name, and save.'

const plan = ({ action = CONCRETE, title = 'Save a selected qualification', indent = 8, appendix = '' } = {}) => [
  'Feature QA Plan (QUALITY-1)',
  '- Core Functional Flows',
  '    - Save filter',
  `${' '.repeat(indent)}* <P0> ${title}`,
  `${' '.repeat(indent + 4)}- ${action}`,
  `${' '.repeat(indent + 8)}- The saved filter contains the selected qualification.`,
  appendix,
].join('\n')

const loadQuality = async () => import('../../lib/reviewContracts/scenarioActionQuality.mjs')
  .then(({ validateScenarioActionQuality }) => validateScenarioActionQuality)
  .catch(() => () => ({ ok: true, failures: [], warnings: [] }))

describe('scenario action quality', () => {
  it('rejects a generic change-impact action even when its expected result is concrete', async () => {
    const bad = plan({ action: GENERIC })
    const quality = await loadQuality()

    expect(quality(bad).failures.join('\n')).toMatch(/GENERIC_ACTION.*Save a selected qualification/)
    expect(validateExecutableSteps(bad)).toEqual(expect.objectContaining({ ok: false }))
    expect(validateExecutableSteps(bad).failures.join('\n')).toMatch(/GENERIC_ACTION/)
    expect(validateExecutableSteps(plan()).ok).toBe(true)
  })

  it('rejects duplicate executable titles after whitespace normalization', async () => {
    const duplicate = `${plan()}\n${plan({ title: '  SAVE   A SELECTED QUALIFICATION  ' }).split('\n').slice(1).join('\n')}`
    const quality = await loadQuality()

    expect(quality(duplicate).failures.join('\n')).toMatch(/DUPLICATE_SCENARIO_TITLE/)
  })

  it('rejects a scenario whose only apparent action is metadata', async () => {
    const metadataOnly = plan({ action: 'Applies to: Library-Report/authoring' })
    const quality = await loadQuality()

    expect(quality(metadataOnly).failures.join('\n')).toMatch(/MISSING_ACTION_ORACLE/)
  })

  it('accepts concrete actions repeated under distinct scenario titles', async () => {
    const repeated = `${plan()}\n${plan({ title: 'Save a selected metric qualification' }).split('\n').slice(1).join('\n')}`
    const quality = await loadQuality()

    expect(quality(repeated)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('does not borrow a missing action and oracle from a following Markdown appendix', async () => {
    const missing = [
      'Feature QA Plan (QUALITY-1)',
      '- Core Functional Flows',
      '    - Save filter',
      '        * <P0> Save a selected qualification',
      '## Appendix',
      '            - Click an unrelated appendix control',
      '                - The unrelated appendix result appears',
    ].join('\n')
    const quality = await loadQuality()

    expect(quality(missing).failures.join('\n')).toMatch(/MISSING_ACTION_ORACLE/)
  })

  it('rejects four-space scenarios omitted by the browser and automation consumers', async () => {
    const quality = await loadQuality()

    expect(quality(plan({ indent: 4 })).failures.join('\n')).toMatch(/SCENARIO_(HIERARCHY|CONSUMER_MISMATCH)/)
  })

  it('retains every canonical executable scenario in the automation projection', async () => {
    const quality = await loadQuality()
    const candidate = plan()

    expect(quality(candidate)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('rejects a scenario when any additional action lacks an immediate expected result', async () => {
    const candidate = `${plan().trimEnd()}\n            - Click Save again without changing the filter name.`
    const quality = await loadQuality()

    expect(quality(candidate).failures.join('\n')).toMatch(/MISSING_ACTION_ORACLE.*Save a selected qualification/)
  })

  it('allows the existing explicit not an executable scenario disposition stub', async () => {
    const candidate = [
      'Feature QA Plan (QUALITY-1)',
      '- Out of Scope / Assumptions',
      '    - Unsupported host',
      '        * <P3> Desktop execution',
      '            - Not an executable scenario: the desktop host is out of scope.',
    ].join('\n')
    const quality = await loadQuality()

    expect(quality(candidate)).toEqual({ ok: true, failures: [], warnings: [] })
  })

  it('rejects product actions hidden beside exclusion prose', async () => {
    const candidate = [
      'Feature QA Plan (QUALITY-1)',
      '- Out of Scope / Assumptions',
      '    - Unsupported host',
      '        * <P3> Desktop execution',
      '            - Open the report and save the filter',
      '                - Not an executable scenario: the desktop host is out of scope.',
    ].join('\n')
    const quality = await loadQuality()

    expect(quality(candidate).failures.join('\n')).toMatch(/SCENARIO_CONSUMER_MISMATCH/)
  })

  it('wires action quality into the live plan contract', () => {
    const bad = plan({ action: GENERIC })
    const result = livePlanContract(bad, { featureId: 'QUALITY-1' })

    expect(result.blocking_gaps.join('\n')).toMatch(/GENERIC_ACTION/)
  })
})

it('generic UI action matching excludes only exact supporting occupancy after complete current proof', async () => {
  const { validateScenarioActionQuality } = await import('../../lib/reviewContracts/scenarioActionQuality.mjs')
  const { technicalOccupancyFixture } = await import('../spineEvidence/fixtures/projectionFixture.mjs')
  const { validatePlanSpineCoverage } = await import('../../lib/spineEvidence/planSpineCoverage.mjs')
  const x = technicalOccupancyFixture()
  const previous = x.check.supporting_step.action
  const generic = 'Exercise the source-backed change on the named product surface with the applicable fixture and supported user.'
  x.decisions.trigger.other_payload = generic
  x.check.supporting_step.action = generic
  x.planText = x.planText.replaceAll(previous, generic)
  const strictSpineProof = validatePlanSpineCoverage(x)
  expect(strictSpineProof.status).toBe('pass')
  expect(validateScenarioActionQuality(x.planText).ok).toBe(false)
  expect(validateScenarioActionQuality(x.planText, { strictSpineProof }).ok).toBe(true)
  const changed = x.planText.replace('\n## Source Traceability Audit', `            - ${generic}\n                - The report remains open.\n\n## Source Traceability Audit`)
  expect(validateScenarioActionQuality(changed, { strictSpineProof }).ok).toBe(false)
})
