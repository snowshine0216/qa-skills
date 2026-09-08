import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { livePlanContract } from '../../lib/generator/livePlanContract.mjs'
import { renderFindings } from '../../lib/changeImpact/renderFindings.mjs'
import {
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from '../../lib/automationSuggestions/renderAutomationSuggestions.mjs'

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

describe('recorded planContract.mjs', () => {
  it('keeps recorded bytes and does not mention Change-impact findings', () => {
    const current = readFileSync(PLAN_CONTRACT)
    const head = execFileSync('git', ['show', 'HEAD:skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/planContract.mjs'], { timeout: SMALL_BINARY_TIMEOUT_MS })
    expect(createHash('sha256').update(current).digest('hex')).toBe(createHash('sha256').update(head).digest('hex'))
    expect(current.toString('utf8')).not.toMatch(/Change-impact findings/)
    expect(current.toString('utf8')).not.toMatch(/Automation suggestions/)
  })
})

describe('livePlanContract', () => {
  it('keeps recorded-only gaps and adds missing heading', () => {
    const result = livePlanContract('Feature QA Plan (WRAP-X)\n', recorded, { platformMatrix: MATRIX })
    expect(result.blocking_gaps).toContain('missing ## Pre-Requisites')
    expect(result.blocking_gaps).toContain('missing ## Change-impact findings')
  })

  it('does not add a missing-heading gap when the empty-state section is present', () => {
    const result = livePlanContract(
      withSection('## Change-impact findings\n\nNo Change-impact findings minted\n'),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps.length).toBeGreaterThan(0)
    expect(result.blocking_gaps).not.toContain('missing ## Change-impact findings')
  })

  it('adds merged unmet as an extra gap and skips open unmet', () => {
    const merged = livePlanContract(
      withSection(renderFindings([{
        change_id: 'PR-1', kind: 'unexercised-fallback', subject: 'pause branch',
        mint: 'changed_condition', state: 'merged', status: 'block', covers: '—', reason: 'missing-cover',
      }])),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(merged.blocking_gaps.some((gap) => gap.includes('merged unmet') && gap.includes('PR-1'))).toBe(true)

    const open = livePlanContract(
      withSection(renderFindings([{
        change_id: 'PR-2', kind: 'unexercised-fallback', subject: 'pause branch',
        mint: 'changed_condition', state: 'open', status: 'warn', covers: '—', reason: 'missing-cover',
      }])),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(open.blocking_gaps.some((gap) => gap.includes('merged unmet') && gap.includes('PR-2'))).toBe(false)
    expect(open.blocking_gaps.some((gap) => gap.includes('PR-2') && gap.includes('warn'))).toBe(false)
  })

  it('adds or-combined, stand-in-oracle, and invented spine token extra gaps', () => {
    const result = livePlanContract(
      withSection(renderFindings([
        {
          change_id: 'PR-3', kind: 'collapsed-transition', subject: 'filter applied',
          mint: 'state_transition', state: 'merged', status: 'block', covers: 'A or B', reason: 'or-combined',
        },
        {
          change_id: 'PR-4', kind: 'unbound-oracle', subject: 'executionTime / L LTS',
          mint: 'regression_oracle', state: 'merged', status: 'block', covers: 'formatted date', reason: 'stand-in-oracle',
        },
        {
          change_id: 'PR-5', kind: 'named-coordinate-drop', subject: 'Fake-Surface/authoring',
          mint: 'surfaces', state: 'merged', status: 'covered', covers: 'x', reason: '—',
        },
      ])),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps.some((gap) => gap.includes('or-combined') && gap.includes('PR-3'))).toBe(true)
    expect(result.blocking_gaps.some((gap) => gap.includes('stand-in-oracle') && gap.includes('PR-4'))).toBe(true)
    expect(result.blocking_gaps.some((gap) => gap.includes('invented spine token') && gap.includes('Fake-Surface/authoring'))).toBe(true)
  })

  it('treats GitHub/PR as satisfying family github', () => {
    const plan = withSection([
      '## Source Traceability Audit',
      '| source_family | disposition | scenario_or_exclusion_refs |',
      '|---|---|---|',
      '| GitHub/PR | used | Snapshot happy path |',
    ].join('\n'))
    const result = livePlanContract(
      plan,
      { featureId: 'WRAP-X', requiredFamilies: ['github'] },
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps).not.toContain('missing source traceability: github')
  })

  it('does not treat oos as a blocking_gap', () => {
    const result = livePlanContract(
      withSection(renderFindings([{
        change_id: 'PR-13466', kind: 'named-coordinate-drop', subject: 'iServer',
        mint: 'surfaces', state: 'merged', status: 'oos', covers: 'iServer out of scope', reason: 'unsupported-execution-unit',
      }])),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps.some((gap) => gap.includes('PR-13466'))).toBe(false)
  })
})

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

describe('livePlanContract singleton Iterates extras', () => {
  it('treats a one-value Iterates line as a blocking gap', () => {
    const result = livePlanContract(
      withSection('            - Iterates: save-outcome = save-over'),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps).toContain('missing ## Change-impact findings')
    expect(result.blocking_gaps).toContain('singleton Iterates: save-outcome = save-over')
  })

  it('does not gap a two-value Iterates loop', () => {
    const result = livePlanContract(
      withSection('            - Iterates: qualification-kind = attribute qualification; set qualification'),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps).toContain('missing ## Change-impact findings')
    expect(result.blocking_gaps).not.toContain(
      'singleton Iterates: qualification-kind = attribute qualification',
    )
    expect(result.blocking_gaps.filter((gap) => gap.startsWith('singleton Iterates:'))).toEqual([])
  })
})

describe('livePlanContract implementation-token spine value extras', () => {
  it('blocks a spine dimension value that is an implementation token', () => {
    const spine = { dimensions: [{ id: 'template-prompt-save-as', values: ['skip SetTemplate'] }] }
    const result = livePlanContract(withSection(''), recorded, { platformMatrix: MATRIX, spine })
    expect(result.blocking_gaps.some((gap) => gap.includes('implementation-token spine value: skip SetTemplate'))).toBe(true)
  })

  it('does not gap a product-language spine value', () => {
    const spine = { dimensions: [{ id: 'template-prompt-save-as', values: ['keep existing template prompt'] }] }
    const result = livePlanContract(withSection(''), recorded, { platformMatrix: MATRIX, spine })
    expect(result.blocking_gaps.filter((gap) => gap.includes('implementation-token spine value:'))).toEqual([])
  })

  it('does not invent a required spine when spine is omitted or empty', () => {
    const omitted = livePlanContract(withSection(''), recorded, { platformMatrix: MATRIX })
    expect(omitted.blocking_gaps.filter((gap) => gap.includes('implementation-token spine value:'))).toEqual([])

    const empty = livePlanContract(withSection(''), recorded, { platformMatrix: MATRIX, spine: {} })
    expect(empty.blocking_gaps.filter((gap) => gap.includes('implementation-token spine value:'))).toEqual([])
  })
})
