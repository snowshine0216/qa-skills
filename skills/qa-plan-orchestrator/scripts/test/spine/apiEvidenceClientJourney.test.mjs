import { describe, expect, it } from 'vitest'
import { apiEvidenceClientJourneyGaps } from '../../lib/spine/apiEvidenceClientJourney.mjs'

const UNCOVERED = 'api-evidenced client kind uncovered: predicate-kind=Call Center form'
const REPLACE_UNCOVERED = 'api-evidenced client kind uncovered: api-operation-type=replace'

function apiClientValue(value, extras = {}) {
  return {
    value,
    feasibility: { routes: ['api'], authoring_surfaces: ['Library'] },
    ...extras,
  }
}

function spineFor(dimensionId, values, extras = {}) {
  return { dimensions: [{ id: dimensionId, values }], ...extras }
}

const UNIT_TABLE = [
  '## Automation suggestions',
  '',
  '### Unit-coverage suggestions',
  '',
  '| change_id | repo | path | function | cases | sentinel | state |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  '| PR-1 | product | src/filters.ts | saveFilter | Call Center form | — | merged |',
  '',
  '### E2e-coverage suggestions',
  '',
  'No e2e-coverage suggestions',
].join('\n')

const CORE_WITHOUT_VALUE = [
  'Plan',
  '- Core Functional Flows',
  '    - Mixed kinds',
  '        * <P0> Save as a Filter persists a named predicate kind',
  '            - Applies to: Library-Report/authoring',
  '            - Click Save as a Filter',
  '                - The standalone filter matches the source',
].join('\n')

const LIBRARY_ITERATES = [
  'Plan',
  '- Core Functional Flows',
  '    - Mixed kinds',
  '        * <P0> Save as a Filter persists each named predicate kind',
  '            - Applies to: Library-Report/authoring',
  '            - Iterates: predicate-kind = Call Center form',
  '            - Click Save as a Filter',
  '                - The standalone filter matches the source',
].join('\n')

const OOS_REPLACE = [
  'Plan',
  '- Out of Scope',
  '    - API types',
  '        * Exclude type replace as not-this-feature',
  '            - Do not exercise type replace',
  '                - replace remains unused',
].join('\n')

describe('apiEvidenceClientJourneyGaps', () => {
  it('unit-table-only fails', () => {
    const spine = spineFor('predicate-kind', [apiClientValue('Call Center form')])
    const plan = `${CORE_WITHOUT_VALUE}\n\n${UNIT_TABLE}`
    const gaps = apiEvidenceClientJourneyGaps(plan, spine)
    expect(gaps.some((gap) => gap.includes(UNCOVERED))).toBe(true)
  })

  it('Library Iterates passes', () => {
    const spine = spineFor('predicate-kind', [apiClientValue('Call Center form')])
    const gaps = apiEvidenceClientJourneyGaps(LIBRARY_ITERATES, spine)
    expect(gaps.some((gap) => gap.includes(UNCOVERED))).toBe(false)
  })

  it('OOS REPLACE passes', () => {
    const spine = spineFor('api-operation-type', [apiClientValue('replace')])
    const gaps = apiEvidenceClientJourneyGaps(OOS_REPLACE, spine)
    expect(gaps.some((gap) => gap.includes(REPLACE_UNCOVERED))).toBe(false)
  })

  it('Developer-only surfaces produce no gap', () => {
    const spine = spineFor('predicate-kind', [{
      value: 'Call Center form',
      feasibility: { routes: ['api'], authoring_surfaces: ['Developer'] },
    }])
    const gaps = apiEvidenceClientJourneyGaps(CORE_WITHOUT_VALUE, spine)
    expect(gaps.some((gap) => gap.includes(UNCOVERED))).toBe(false)
  })

  it('collapsed value produces no gap', () => {
    const spine = spineFor('predicate-kind', [
      apiClientValue('Call Center form', { role: 'collapsed' }),
    ])
    const gaps = apiEvidenceClientJourneyGaps(CORE_WITHOUT_VALUE, spine)
    expect(gaps.some((gap) => gap.includes(UNCOVERED))).toBe(false)
  })

  it('justified spine out-of-scope disposition produces no gap', () => {
    const spine = spineFor('predicate-kind', [apiClientValue('Call Center form')], {
      'out-of-scope': [{
        id: 'predicate-kind:Call Center form',
        reason: 'hide-gate: not this feature',
      }],
    })
    const gaps = apiEvidenceClientJourneyGaps(CORE_WITHOUT_VALUE, spine)
    expect(gaps.some((gap) => gap.includes(UNCOVERED))).toBe(false)
  })
})
