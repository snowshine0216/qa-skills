import { describe, expect, it } from 'vitest'
import { generatorVisibleTraceabilityRows } from '../../lib/changeImpact/githubTraceability.mjs'
import {
  insertChangeImpactSection,
  renderFindings,
} from '../../lib/changeImpact/renderFindings.mjs'
import { mintE2eRows } from '../../lib/automationSuggestions/mintE2eRows.mjs'
import { mintUnitRows } from '../../lib/automationSuggestions/mintUnitRows.mjs'
import {
  AUTOMATION_HEADING,
  E2E_HEADING,
  EMPTY_E2E_SENTENCE,
  EMPTY_UNIT_SENTENCE,
  UNIT_HEADING,
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from '../../lib/automationSuggestions/renderAutomationSuggestions.mjs'
import { deriveAutomationSuggestions } from '../../lib/refine/deriveAutomationSuggestions.mjs'
import {
  LIBRARY_REPORT_MATRIX,
  pr13466Row,
  pr1655Row,
  traceabilityTable,
} from '../changeImpact/fixtures/traceabilityTable.mjs'

const COVERING_TITLE = 'Truthy Last Updated renders locale-formatted time beside row and column counts'
const SHELL = [
  '## Coverage Draft',
  '- Core Functional Flows',
  '    - Footer presence contract',
  `        * <P1> ${COVERING_TITLE}`,
  '            - Follow CS-1 on the normal grid report.',
  '                - The footer uses the translated Last Updated template.',
  '## Source Traceability Audit',
  '',
  '| source_family |',
  '',
  '## Change-impact findings',
  '',
  'No Change-impact findings minted',
  '',
  '## Journey Synthesis Table',
  '',
  '| journey_name |',
].join('\n')

const PATCH = [
  'diff --git a/production/src/store/doc-view-slice/doc-view-slice.ts b/production/src/store/doc-view-slice/doc-view-slice.ts',
  '--- a/production/src/store/doc-view-slice/doc-view-slice.ts',
  '+++ b/production/src/store/doc-view-slice/doc-view-slice.ts',
  '@@ -1,3 +1,6 @@',
  ' export const slice = {',
  '+function updateDossierBulk(dossierData) {',
  '+  state.executionTime = dossierData.executionTime',
  '+}',
].join('\n')

const TESTED_PATCH = [
  PATCH,
  'diff --git a/production/src/store/doc-view-slice/doc-view-slice.test.ts b/production/src/store/doc-view-slice/doc-view-slice.test.ts',
  '--- a/production/src/store/doc-view-slice/doc-view-slice.test.ts',
  '+++ b/production/src/store/doc-view-slice/doc-view-slice.test.ts',
  '@@ -1 +1,2 @@',
  '+expect(updateDossierBulk).toBeDefined()',
].join('\n')

const NARRATIVE = [
  '## PR-1655',
  '',
  '- Repository: mstr-modules/react-report-editor',
  '- URL: https://github.com/mstr-modules/react-report-editor/pull/1655',
].join('\n')

const SPINE = { platform_matrix: LIBRARY_REPORT_MATRIX, dimensions: [] }

function filledPlan() {
  const rows = generatorVisibleTraceabilityRows(traceabilityTable([pr1655Row()]))
  return insertAutomationSuggestionsSection(SHELL, renderAutomationSuggestions({
    unitRows: mintUnitRows(rows, { patchesByChangeId: { 'PR-1655': PATCH }, githubDiffText: NARRATIVE }),
    e2eRows: mintE2eRows(rows, { spine: SPINE }),
  }))
}

describe('deriveAutomationSuggestions', () => {
  it('leaves a frozen-bound plan byte-identical', () => {
    const before = filledPlan()
    expect(deriveAutomationSuggestions({
      plan: before,
      traceabilityText: '',
      spine: SPINE,
      githubDiffText: '',
      patchesByChangeId: {},
      frozenBound: true,
      generator: 'simplified',
    })).toBe(before)
  })

  it('does not insert Automation suggestions for leftover comprehensive', () => {
    expect(SHELL).not.toContain(AUTOMATION_HEADING)
    const derived = deriveAutomationSuggestions({
      plan: SHELL,
      traceabilityText: traceabilityTable([pr1655Row()]),
      spine: SPINE,
      githubDiffText: NARRATIVE,
      patchesByChangeId: { 'PR-1655': PATCH },
      frozenBound: false,
      generator: 'comprehensive',
    })
    expect(derived).toBe(SHELL)
    expect(derived).not.toContain(AUTOMATION_HEADING)
  })

  it('inferred simplified inserts both ### and empty-state sentences when mint is empty', () => {
    const derived = deriveAutomationSuggestions({
      plan: SHELL,
      traceabilityText: '',
      spine: { platform_matrix: [], dimensions: [] },
      githubDiffText: '',
      patchesByChangeId: {},
      frozenBound: false,
    })
    expect(derived.indexOf('## Journey Synthesis Table')).toBeLessThan(derived.indexOf(AUTOMATION_HEADING))
    expect(derived).toContain(UNIT_HEADING)
    expect(derived).toContain(E2E_HEADING)
    expect(derived).toContain(EMPTY_UNIT_SENTENCE)
    expect(derived).toContain(EMPTY_E2E_SENTENCE)
    expect(derived).toContain(`        * <P1> ${COVERING_TITLE}`)
  })

  it('drops unit rows when a later patch contains a unit-test path', () => {
    const before = filledPlan()
    expect(before).toContain('updateDossierBulk')
    const derived = deriveAutomationSuggestions({
      plan: before,
      traceabilityText: traceabilityTable([pr1655Row()]),
      spine: SPINE,
      githubDiffText: NARRATIVE,
      patchesByChangeId: { 'PR-1655': TESTED_PATCH },
      frozenBound: false,
      generator: 'simplified',
    })
    const automation = derived.slice(derived.indexOf(AUTOMATION_HEADING))
    expect(automation).toContain(EMPTY_UNIT_SENTENCE)
    expect(automation).not.toContain('updateDossierBulk')
    expect(derived).toContain(`        * <P1> ${COVERING_TITLE}`)
    expect(derived).toContain('## Change-impact findings')
  })

  it('drops Library e2e rows when justified CIF OOS now covers that coordinate', () => {
    const plan = insertChangeImpactSection(SHELL, renderFindings([{
      change_id: 'PR-1655',
      kind: 'named-coordinate-drop',
      subject: 'Library-Report/authoring',
      mint: 'surfaces',
      state: 'merged',
      status: 'oos',
      covers: 'authoring out of scope',
      reason: 'unsupported-execution-unit',
    }]))
    const derived = deriveAutomationSuggestions({
      plan,
      traceabilityText: traceabilityTable([pr1655Row()]),
      spine: SPINE,
      githubDiffText: NARRATIVE,
      patchesByChangeId: {},
      frozenBound: false,
      generator: 'simplified',
    })
    const automation = derived.slice(derived.indexOf(AUTOMATION_HEADING))
    expect(automation).not.toMatch(/Library-Report \| authoring/)
    expect(automation).toMatch(/Library-Report \| consumption/)
  })

  it('replaces a skip reason when the GitHub-named coordinate changes', () => {
    const before = insertAutomationSuggestionsSection(SHELL, renderAutomationSuggestions({
      unitRows: [],
      e2eRows: mintE2eRows(
        generatorVisibleTraceabilityRows(traceabilityTable([pr13466Row()])),
        { spine: SPINE },
      ),
    }))
    expect(before).toContain('iServer is not Library')
    const derived = deriveAutomationSuggestions({
      plan: before,
      traceabilityText: traceabilityTable([pr13466Row({ surfaces: 'BIWeb dossier' })]),
      spine: SPINE,
      githubDiffText: '',
      patchesByChangeId: {},
      frozenBound: false,
      generator: 'simplified',
    })
    const automation = derived.slice(derived.indexOf(AUTOMATION_HEADING))
    expect(automation).toContain('BIWeb is not Library')
    expect(automation).not.toContain('iServer is not Library')
  })
})
