import { describe, it, expect } from 'vitest'
import { PLACEHOLDER_PATTERN } from '../../../../../../../lib/qa-review/index.mjs'
import { buildProgram, caseContext } from '../../../../lib/adapters/wdio-jenkins/resolve/context.mjs'
import { resolveActions } from '../../../../lib/adapters/wdio-jenkins/resolve/actions.mjs'
import { SHA8, SPECS, SPEC_ROOT, fixtureFiles, spec } from './fixtureSources.mjs'

const program = buildProgram({ files: fixtureFiles(), sha8: SHA8, specRoot: SPEC_ROOT })
const actionsOf = (specPath, tcId, prog = program) => resolveActions(caseContext(prog, specPath, tcId))

describe('resolveActions on real specs', () => {
  it('menubar: page-object calls with literal args, and the since lines as expected', () => {
    const out = actionsOf(SPECS.menubar, 'TC85654')
    expect(out.actions).toEqual({
      value: [
        'libraryPage.createNewReportByUrl({})',
        "reportMenubar.clickMenuItem('File')",
        "reportMenubar.clickMenuItem('File')",
        "reportDatasetPanel.selectMultipleItemsInObjectList(['Schema Objects', 'Attributes', 'Time'])",
      ],
      source: spec('menubar', 36),
    })
    expect(out.expected).toEqual({ value: 'The File menu should list Close, instead we have #{actual} (toBe(true))', source: spec('menubar', 36) })
  })

  it('reset: non-literal args are kept as their expression text', () => {
    const out = actionsOf(SPECS.reset, 'TC56739')
    expect(out.actions.value).toEqual([
      'libraryPage.moveDossierIntoViewPort(dossier3.name)',
      'libraryPage.openDossierInfoWindow(dossier3.name)',
      'libraryPage.scrollPageToBottom()',
      "infoWindow.showIconTooltip({ option: 'Reset' })",
      'infoWindow.close()',
    ])
    expect(out.expected.value).toBe('isResetDisabled is supposed to be #{expected}, instead we have #{actual} (toBe(true))')
  })

  it('a screenshot comparison is a visual expectation (and stays an action)', () => {
    const out = actionsOf(SPECS.dnd, 'TC99679_01')
    expect(out.expected.value.split('\n')).toEqual([
      "screenshot 'TC99679_01_01' matches its baseline (object panel view in pause mode)",
      "screenshot 'TC99679_01_02' matches its baseline (report authoring view in design mode)",
    ])
    expect(out.actions.value).toContain("takeScreenshotByElement(reportDatasetPanel.ObjectsPanel, 'TC99679_01_01', 'object panel view in pause mode')")
  })

  it('a multi-line call is collapsed to one line', () => {
    expect(actionsOf(SPECS.rendering, 'BCIN-9890_01').actions.value[2])
      .toBe("takeScreenshotByElement(reportPage.getReportGridContent(), 'BCIN-9890_01_01', 'Run report in consumption')")
  })
})

const X = 'tests/wdio/specs/x.spec.js'
const inline = (body) => buildProgram({ files: { [X]: `describe('d', () => {\n  it('[TC1] t', async () => {\n${body}\n  });\n});\n` }, sha8: SHA8, specRoot: SPEC_ROOT })

describe('resolveActions bounds and hygiene', () => {
  it('login arguments are masked and placeholders neutralized', () => {
    const out = actionsOf(X, 'TC1', inline("    await loginPage.login('u', 'secret-pw');\n    await grid.check('<state>');\n    expect(await grid.count()).toBe(3);"))
    expect(out.actions.value).toEqual(['loginPage.login(***)', "grid.check('‹state›')"])
    expect(out.expected.value).toBe('expect(await grid.count()).toBe(3)')
    expect(JSON.stringify(out)).not.toMatch(PLACEHOLDER_PATTERN)
    expect(JSON.stringify(out)).not.toContain('secret-pw')
  })

  it('an expression-bodied it callback yields its call', () => {
    const prog = buildProgram({ files: { [X]: "describe('d', () => {\n  it('[TC1] t', async () =>\n    runWithCleanState(cleanState, runTC1));\n});\n" }, sha8: SHA8, specRoot: SPEC_ROOT })
    expect(actionsOf(X, 'TC1', prog).actions.value).toEqual(['runWithCleanState(cleanState, runTC1)'])
  })

  it('no assertion: expected unresolved; empty it block: actions unresolved', () => {
    const out = actionsOf(X, 'TC1', inline(''))
    expect(out.actions).toEqual({ unresolved: 'need page-object calls in the it block for [TC1] (none found)' })
    expect(out.expected).toEqual({ unresolved: 'need an expect/since assertion in the it block for [TC1] (none found)' })
  })
})
