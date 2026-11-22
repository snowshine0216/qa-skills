// BCIN-9446_02 shape (reportSeamlessEditing, 2026-11-21): the it block opens its report through a
// describe-local helper (`openReport(objectPromptAttributeReport, true)`) whose body makes the
// open helper call; the report constant comes from a sibling `./objects.js`, not a constants module.
import { describe, it, expect } from 'vitest'
import { buildProgram, caseContext } from '../../../../lib/adapters/wdio-jenkins/resolve/context.mjs'
import { resolveObjects } from '../../../../lib/adapters/wdio-jenkins/resolve/objects.mjs'
import { SHA8, SPEC_ROOT, fixtureFiles } from './fixtureSources.mjs'

const DIR = 'tests/wdio/specs/regression/reportEditor/seamless'
const L = `${DIR}/l.spec.js`
const OBJECTS = `${DIR}/objects.js`
const LOCAL_GUID = '04232871734CDBC37766DAAD86F99BB0'

const localSpec = (helpers, itBody) => buildProgram({
  files: {
    ...fixtureFiles(),
    [OBJECTS]: `export const localReport = { id: '${LOCAL_GUID}', name: 'RPT_LOCAL' };\n`,
    [L]: "import * as reportConstants from '../../../../constants/report.js';\nimport { localReport } from './objects.js';\n" +
      "describe('d', () => {\n  const project = reportConstants.tutorialProject;\n" + helpers +
      `  it('[TC1] t', async () => {\n${itBody}\n  });\n});\n`,
  },
  sha8: SHA8,
  specRoot: SPEC_ROOT,
})
const objectsOf = (prog) => resolveObjects(caseContext(prog, L, 'TC1'))

const OPEN_REPORT = '  const openReport = async (report, prompt = false) => {\n' +
  '    await libraryPage.openReportByUrl({ projectId: project.id, documentId: report.id, prompt });\n  };\n'

describe('resolveObjects: an open helper call inside a local function the it block calls', () => {
  it('binds the parameters to the caller arguments; the sibling module constant is spec-sourced', () => {
    const out = objectsOf(localSpec(OPEN_REPORT, '    await resetReport(localReport);\n    await openReport(localReport, true);'))
    expect(out.object).toEqual({
      guid: { value: LOCAL_GUID, source: `spec:${OBJECTS}@${SHA8}:L1` },
      name: { value: 'RPT_LOCAL', source: `spec:${OBJECTS}@${SHA8}:L1` },
    })
    expect(out.project).toEqual({
      guid: { value: 'B7CA92F04B9FAE8D941C3E9B7E0CD754', source: 'constant:report.tutorialProject.id' },
      name: { value: 'MicroStrategy Tutorial', source: 'constant:report.tutorialProject.name' },
    })
    expect(out.open).toMatchObject({ method: 'openReportByUrl', line: 6, via: { fn: 'openReport', line: 10 } })
  })

  it('an absent argument takes the parameter default, evaluated where the function is defined', () => {
    const helper = '  const openDefault = async (report = localReport) => {\n' +
      '    await libraryPage.editReportByUrl({ projectId: project.id, dossierId: report.id });\n  };\n'
    const out = objectsOf(localSpec(helper, '    await openDefault();\n    await reportToolbar.switchToDesignMode();'))
    expect(out.object.guid.value).toBe(LOCAL_GUID)
    expect(out.open).toMatchObject({ method: 'editReportByUrl', via: { fn: 'openDefault' } })
  })

  it('a caller local passed as the argument is evaluated in the caller scope', () => {
    const out = objectsOf(localSpec(OPEN_REPORT, '    const report = reportConstants.UIReportProductWithPageBy;\n    await openReport(localReport);'))
    expect(out.object.guid.value).toBe(LOCAL_GUID)
  })

  it('a destructured parameter stays unknown and never takes an outer binding of the same name', () => {
    const helper = "  const report = { id: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', name: 'Outer' };\n" +
      '  const openIt = async ({ report }) => {\n' +
      '    await libraryPage.editReportByUrl({ projectId: project.id, dossierId: report.id });\n  };\n'
    const out = objectsOf(localSpec(helper, '    await openIt({ report: localReport });\n    await reportToolbar.switchToDesignMode();'))
    expect(out.object.guid.unresolved).toMatch(/^need report\.id \(/)
    expect(out.open).toMatchObject({ method: 'editReportByUrl', via: { fn: 'openIt' } })
  })

  it('looks one level deep only', () => {
    const helpers = `${OPEN_REPORT}  const outer = async () => { await openReport(localReport); };\n`
    const out = objectsOf(localSpec(helpers, '    await outer();\n    await reportToolbar.switchToDesignMode();'))
    expect(out.open).toBeNull()
  })
})
