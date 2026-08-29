import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  AUTOMATION_HEADING,
  E2E_HEADER_LINE,
  E2E_SEPARATOR_LINE,
  EMPTY_E2E_SENTENCE,
  EMPTY_UNIT_SENTENCE,
  UNIT_HEADER_LINE,
  UNIT_SEPARATOR_LINE,
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from '../../lib/automationSuggestions/renderAutomationSuggestions.mjs'

const PROTOTYPE = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../.scratch/qpo-pr-suspicion-and-defect-refine/prototypes/20-automation-suggestions-bcin-9016.md',
)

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
  mode: 'authoring',
  transition: 'first Library open of a grid report',
  oracle: 'executionTime / L LTS',
  sentinel: 'executionTime 0 keeps rowsColsStatus',
  fixture_role: 'normal-grid',
  skip: '—',
  state: 'merged',
}

describe('renderAutomationSuggestions', () => {
  it('renders both empty-state sentences and no tables when both halves are empty', () => {
    expect(renderAutomationSuggestions({ unitRows: [], e2eRows: [] })).toBe([
      '## Automation suggestions',
      '',
      '### Unit-coverage suggestions',
      '',
      EMPTY_UNIT_SENTENCE,
      '',
      '### E2e-coverage suggestions',
      '',
      EMPTY_E2E_SENTENCE,
      '',
    ].join('\n'))
  })

  it('uses the prototype 20 seven-column then nine-column headers byte-for-byte', () => {
    const prototype = readFileSync(PROTOTYPE, 'utf8')
    const unitHeader = prototype.split('\n').find((line) => line.startsWith('| change_id | repo |'))
    const unitSeparator = prototype.split('\n').find((line) => line.startsWith('| --- | --- | --- | --- | --- | --- | --- |'))
    const e2eHeader = prototype.split('\n').find((line) => line.startsWith('| change_id | surface |'))
    const e2eSeparator = prototype.split('\n').find((line) => (
      line.startsWith('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    ))
    expect(unitHeader).toBe('| change_id | repo | path | function | cases | sentinel | state |')
    expect(unitSeparator).toBe('| --- | --- | --- | --- | --- | --- | --- |')
    expect(e2eHeader).toBe('| change_id | surface | mode | transition | oracle | sentinel | fixture_role | skip | state |')
    expect(e2eSeparator).toBe('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    expect(UNIT_HEADER_LINE).toBe(unitHeader)
    expect(UNIT_SEPARATOR_LINE).toBe(unitSeparator)
    expect(E2E_HEADER_LINE).toBe(e2eHeader)
    expect(E2E_SEPARATOR_LINE).toBe(e2eSeparator)
    const rendered = renderAutomationSuggestions({ unitRows: [UNIT_ROW], e2eRows: [E2E_ROW] })
    expect(rendered).toContain(unitHeader)
    expect(rendered).toContain(e2eHeader)
    expect(rendered).not.toMatch(/\* <P\d+>/)
    expect(rendered).not.toContain('REQUIRED_LAYERS')
  })
})

describe('insertAutomationSuggestionsSection', () => {
  const section = renderAutomationSuggestions({ unitRows: [], e2eRows: [] })
  const sta = '## Source Traceability Audit\n\n| source_family |\n'
  const cif = '## Change-impact findings\n\nNo Change-impact findings minted\n'
  const jst = '## Journey Synthesis Table\n\n| journey_name |\n'

  it('places the section after Journey Synthesis Table and leaves CIF before it', () => {
    const plan = `## Coverage Draft\n\n${sta}\n${cif}\n${jst}`
    const inserted = insertAutomationSuggestionsSection(plan, section)
    expect(inserted.indexOf('## Change-impact findings')).toBeLessThan(inserted.indexOf('## Journey Synthesis Table'))
    expect(inserted.indexOf('## Journey Synthesis Table')).toBeLessThan(inserted.indexOf(AUTOMATION_HEADING))
    expect(inserted).toContain(EMPTY_UNIT_SENTENCE)
    expect(inserted).toContain(EMPTY_E2E_SENTENCE)
  })

  it('replaces an existing Automation suggestions section', () => {
    const plan = `${jst}\n## Automation suggestions\n\n### Unit-coverage suggestions\n\n| old |\n`
    const inserted = insertAutomationSuggestionsSection(
      plan,
      renderAutomationSuggestions({ unitRows: [UNIT_ROW], e2eRows: [] }),
    )
    expect(inserted).toContain('production/src/store/types.ts')
    expect(inserted).not.toContain('| old |')
    expect(inserted.match(/## Automation suggestions/g)).toHaveLength(1)
  })
})
