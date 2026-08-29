import { describe, expect, it } from 'vitest'
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import {
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from '../../lib/automationSuggestions/renderAutomationSuggestions.mjs'

const LEAF_TITLE = 'First Library open of a grid report shows Last Updated in the existing bottom bar'

const UNIT_ROW = {
  change_id: 'PR-1655',
  repo: 'mstr-modules/react-report-editor',
  path: 'production/src/store/doc-view-slice/doc-view-slice.ts',
  function: 'updateDossierBulk',
  cases: 'copies dossierData.executionTime; omitted field dispatches undefined',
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

const DRAFT = [
  'Feature QA Plan (ISOLATE-1)',
  '## Coverage Draft',
  '- EndToEnd',
  '    - Library report footer',
  `        * <P1> ${LEAF_TITLE}`,
  '            - Follow CS-1 on the normal grid report.',
  '                - Last Updated is locale L LTS beside row and column counts.',
  '## Source Traceability Audit',
  '',
  '| source_family |',
  '',
  '## Journey Synthesis Table',
  '',
  '| journey_name |',
].join('\n')

describe('qa-browser-test cannot see suggestion rows as * <P#>', () => {
  it('parses the Coverage Draft leaf and ignores Automation table cells as scenarios', () => {
    const section = renderAutomationSuggestions({ unitRows: [UNIT_ROW], e2eRows: [E2E_ROW] })
    expect(section).not.toMatch(/\* <P\d+>/)
    const plan = insertAutomationSuggestionsSection(DRAFT, section)
    const titles = parseQaPlan(plan).scenarios.map((scenario) => scenario.title)
    expect(titles).toContain(LEAF_TITLE)
    expect(titles.some((title) => title.includes('PR-1655'))).toBe(false)
    expect(titles.some((title) => title.includes(UNIT_ROW.path))).toBe(false)
    expect(titles.some((title) => title.includes(E2E_ROW.transition))).toBe(false)
  })
})
