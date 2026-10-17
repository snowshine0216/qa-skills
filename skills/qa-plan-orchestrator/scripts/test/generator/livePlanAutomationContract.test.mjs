import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs"
import { livePlanContract } from "../../lib/generator/livePlanContract.mjs"
import { renderFindings } from "../../lib/changeImpact/renderFindings.mjs"
import {
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from "../../lib/automationSuggestions/renderAutomationSuggestions.mjs"

const PLAN_CONTRACT = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../benchmarks/dynamic-template-v5/lib/planContract.mjs',
)

const MATRIX = [{ token: 'Library-Report', modes: ['authoring', 'consumption'] }]
const recorded = { featureId: 'WRAP-X', requiredFamilies: ['jira'] }

function withSection(section) {
  return [
    'Feature QA Plan (WRAP-X)',
    '## Pre-Requisites',
    section.trim(),
    '## Journey Synthesis Table',
  ].join('\n\n')
}

describe('livePlanContract automation extras', () => {
  const emptyAutomation = renderAutomationSuggestions({ unitRows: [], e2eRows: [] })
  const emptyCif = '## Change-impact findings\n\nNo Change-impact findings minted\n'

  function withAutomation(section) {
    return insertAutomationSuggestionsSection(withSection(`${emptyCif}\n${section}`), emptyAutomation)
      .replace(emptyAutomation.trim(), section.trim())
  }

  it('adds missing Automation headings and does not gap empty-state sentences', () => {
    const missing = livePlanContract(withSection(emptyCif), recorded, { platformMatrix: MATRIX })
    expect(missing.blocking_gaps).toContain('missing ## Automation suggestions')

    const empty = livePlanContract(
      insertAutomationSuggestionsSection(withSection(emptyCif), emptyAutomation),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(empty.blocking_gaps.length).toBeGreaterThan(0)
    expect(empty.blocking_gaps).not.toContain('missing ## Automation suggestions')
    expect(empty.blocking_gaps).not.toContain('missing ### Unit-coverage suggestions')
    expect(empty.blocking_gaps).not.toContain('missing ### E2e-coverage suggestions')
    expect(empty.blocking_gaps.join('\n')).not.toMatch(/WDIO|product unit test|product-test/i)
  })

  it('adds unparseable and malformed-cell extra gaps', () => {
    const unparseable = livePlanContract(
      withAutomation([
        '## Automation suggestions',
        '',
        '### Unit-coverage suggestions',
        '',
        '| nope |',
        '',
        '### E2e-coverage suggestions',
        '',
        'No e2e-coverage suggestions',
      ].join('\n')),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(unparseable.blocking_gaps).toContain('unparseable unit-coverage suggestions table')

    const malformed = livePlanContract(
      insertAutomationSuggestionsSection(withSection(emptyCif), renderAutomationSuggestions({
        unitRows: [{
          change_id: '', repo: '', path: '', function: '—', cases: '', sentinel: '—', state: 'merged',
        }],
        e2eRows: [{
          change_id: 'PR-1',
          surface: 'Library-Report',
          mode: 'authoring or consumption',
          transition: 'filter or selector',
          oracle: 'executionTime / L LTS',
          sentinel: 'pause',
          fixture_role: '11111111-1111-1111-1111-111111111111',
          skip: 'will author later',
          state: 'merged',
        }, {
          change_id: 'PR-2',
          surface: 'iServer',
          mode: '—',
          transition: '—',
          oracle: '—',
          sentinel: '—',
          fixture_role: '—',
          skip: '',
          state: 'merged',
        }],
      })),
      recorded,
      { platformMatrix: MATRIX },
    )
    const text = malformed.blocking_gaps.join('\n')
    expect(text).toMatch(/blank unit change_id|blank required/)
    expect(text).toMatch(/authoring or consumption/)
    expect(text).toMatch(/filter or selector/)
    expect(text).toMatch(/fixture_role/)
    expect(text).toMatch(/non-empty skip on Library|Library/)
    expect(text).toMatch(/empty skip|iServer/)
  })
})

describe('livePlanContract api-evidenced client journey extras', () => {
  const UNCOVERED = 'api-evidenced client kind uncovered: predicate-kind=Call Center form'
  const spine = {
    platform_matrix: MATRIX,
    dimensions: [{
      id: 'predicate-kind',
      values: [{
        value: 'Call Center form',
        feasibility: { routes: ['api'], authoring_surfaces: ['Library'] },
      }],
    }],
  }
  const emptyCif = '## Change-impact findings\n\nNo Change-impact findings minted\n'
  const unitTable = [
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

  it('adds uncovered gap when only a unit table names the api/Library value', () => {
    const plan = [
      'Feature QA Plan (WRAP-X)',
      '- Core Functional Flows',
      '    - Mixed kinds',
      '        * <P0> Save as a Filter persists a named predicate kind',
      '            - Applies to: Library-Report/authoring',
      '            - Click Save as a Filter',
      '                - The standalone filter matches the source',
      '## Pre-Requisites',
      emptyCif,
      '## Journey Synthesis Table',
      unitTable,
    ].join('\n')
    const result = livePlanContract(plan, recorded, { platformMatrix: MATRIX, spine })
    expect(result.blocking_gaps.some((gap) => gap.includes(UNCOVERED))).toBe(true)
  })

  it('does not add uncovered gap when Library Iterates proves the value', () => {
    const plan = [
      'Feature QA Plan (WRAP-X)',
      '- Core Functional Flows',
      '    - Mixed kinds',
      '        * <P0> Save as a Filter persists each named predicate kind',
      '            - Applies to: Library-Report/authoring',
      '            - Iterates: predicate-kind = Call Center form',
      '            - Click Save as a Filter',
      '                - The standalone filter matches the source',
      '## Pre-Requisites',
      emptyCif,
      '## Journey Synthesis Table',
    ].join('\n')
    const result = livePlanContract(plan, recorded, { platformMatrix: MATRIX, spine })
    expect(result.blocking_gaps.some((gap) => gap.includes(UNCOVERED))).toBe(false)
  })
})
