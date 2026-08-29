import { describe, expect, it } from 'vitest'
import { parseAutomationSuggestions } from '../../lib/automationSuggestions/parseAutomationSuggestions.mjs'
import {
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from '../../lib/automationSuggestions/renderAutomationSuggestions.mjs'

const UNIT_ROW = {
  change_id: 'PR-1655',
  repo: 'mstr-modules/react-report-editor',
  path: 'production/src/store/types.ts',
  function: '—',
  cases: 'optional executionTime on DocViewDefinition',
  sentinel: 'executionTime 0 keeps rowsColsStatus',
  state: 'merged',
}

const E2E_ROW = {
  change_id: 'PR-1655',
  surface: 'Library-Report',
  mode: 'consumption',
  transition: 'change a report filter after first open',
  oracle: 'executionTime / L LTS',
  sentinel: 'partial JSON still carries executionTime',
  fixture_role: 'filter-grid',
  skip: '—',
  state: 'merged',
}

const PLAN_SHELL = [
  '## Source Traceability Audit',
  '',
  '| source_family |',
  '',
  '## Journey Synthesis Table',
  '',
  '| journey_name |',
].join('\n')

describe('parseAutomationSuggestions', () => {
  it('round-trips rendered unit and e2e tables', () => {
    const plan = insertAutomationSuggestionsSection(
      PLAN_SHELL,
      renderAutomationSuggestions({ unitRows: [UNIT_ROW], e2eRows: [E2E_ROW] }),
    )
    expect(parseAutomationSuggestions(plan)).toEqual({
      present: true,
      unit: { present: true, empty: false, parseable: true, rows: [UNIT_ROW] },
      e2e: { present: true, empty: false, parseable: true, rows: [E2E_ROW] },
    })
  })

  it('parses both empty-state sentences', () => {
    const plan = insertAutomationSuggestionsSection(
      PLAN_SHELL,
      renderAutomationSuggestions({ unitRows: [], e2eRows: [] }),
    )
    expect(parseAutomationSuggestions(plan)).toEqual({
      present: true,
      unit: { present: true, empty: true, parseable: true, rows: [] },
      e2e: { present: true, empty: true, parseable: true, rows: [] },
    })
  })

  it('reports missing parent heading', () => {
    expect(parseAutomationSuggestions(PLAN_SHELL)).toEqual({
      present: false,
      unit: { present: false, empty: false, parseable: false, rows: [] },
      e2e: { present: false, empty: false, parseable: false, rows: [] },
    })
  })

  it('reports a missing unit ### as unparseable for that half', () => {
    const plan = `${PLAN_SHELL}\n## Automation suggestions\n\n### E2e-coverage suggestions\n\nNo e2e-coverage suggestions\n`
    const parsed = parseAutomationSuggestions(plan)
    expect(parsed.present).toBe(true)
    expect(parsed.unit).toEqual({ present: false, empty: false, parseable: false, rows: [] })
    expect(parsed.e2e.parseable).toBe(true)
  })

  it('reports wrong columns as unparseable', () => {
    const plan = [
      PLAN_SHELL,
      '## Automation suggestions',
      '',
      '### Unit-coverage suggestions',
      '',
      '| nope |',
      '',
      '### E2e-coverage suggestions',
      '',
      'No e2e-coverage suggestions',
    ].join('\n')
    const parsed = parseAutomationSuggestions(plan)
    expect(parsed.unit.parseable).toBe(false)
    expect(parsed.e2e).toMatchObject({ present: true, empty: true, parseable: true, rows: [] })
  })
})
