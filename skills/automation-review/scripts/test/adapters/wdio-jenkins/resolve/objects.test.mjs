import { describe, it, expect } from 'vitest'
import { GUID_PATTERN } from '../../../../../../../lib/qa-review/index.mjs'
import { buildProgram, caseContext } from '../../../../lib/adapters/wdio-jenkins/resolve/context.mjs'
import { resolveObjects } from '../../../../lib/adapters/wdio-jenkins/resolve/objects.mjs'
import { SHA8, SPECS, SPEC_ROOT, fixtureFiles, spec } from './fixtureSources.mjs'

const program = buildProgram({ files: fixtureFiles(), sha8: SHA8, specRoot: SPEC_ROOT })
const objectsOf = (specPath, tcId, prog = program) => resolveObjects(caseContext(prog, specPath, tcId))

describe('resolveObjects on real specs', () => {
  it('namespace constants through a project reference (editReportByUrl)', () => {
    const out = objectsOf(SPECS.dnd, 'TC99679_01')
    expect(out.object).toEqual({
      guid: { value: '3BD964B01F4D3233EA24C095FC4B4EB1', source: 'constant:report.UIReportProductWithPageBy.id' },
      name: { value: 'r01-UI.products sales with page by', source: 'constant:report.UIReportProductWithPageBy.name' },
    })
    expect(out.project).toEqual({
      guid: { value: 'B7CA92F04B9FAE8D941C3E9B7E0CD754', source: 'constant:report.tutorialProject.id' },
      name: { value: 'MicroStrategy Tutorial', source: 'constant:report.tutorialProject.name' },
    })
    expect(out.open).toMatchObject({ method: 'editReportByUrl', line: 41 })
  })

  it('a local report literal whose projectId points at an aliased constant (openReportByUrl first)', () => {
    const out = objectsOf(SPECS.rendering, 'BCIN-9890_01')
    expect(out.object.guid).toEqual({ value: '99DCD77DDE4C75E5E82C14B55C2998A5', source: spec('rendering', 43) })
    expect(out.object.name).toEqual({ value: 'rec01. attr+metric in column', source: spec('rendering', 42) })
    expect(out.project.guid).toEqual({ value: 'B7CA92F04B9FAE8D941C3E9B7E0CD754', source: 'constant:report.tutorialProject.id' })
    expect(out.project.name).toEqual({ value: 'MicroStrategy Tutorial', source: 'constant:report.tutorialProject.name' })
    expect(out.open).toMatchObject({ method: 'openReportByUrl', line: 46 })
  })

  it('no helper call: the first constant shaped { id, name, project } referenced in the it block', () => {
    const out = objectsOf(SPECS.reset, 'TC56739')
    const at = `${SPECS.reset}:L`
    const objectReason = `no open/edit helper call in the it block; first referenced constant: dossier3 at ${at}21 (Reset - New, 73EE73614618EAF965AFA199772BABE1) — not confirmed as the opened object`
    const projectReason = `no open/edit helper call in the it block; first referenced constant: dossier3.project at ${at}24 (MicroStrategy Tutorial, 9D8A49D54E04E0BE62C877ACC18A5A0A) — not confirmed as the opened object's project`
    expect(out.object).toEqual({ guid: { unresolved: objectReason }, name: { unresolved: objectReason } })
    expect(out.project).toEqual({ guid: { unresolved: projectReason }, name: { unresolved: projectReason } })
    expect(out.open).toBeNull()
  })

  it('property keys are not references: { dossier: dossier } names the dossier constant as the candidate', () => {
    expect(objectsOf(SPECS.reset, 'TC56740').object.guid.unresolved).toMatch(/first referenced constant: dossier at .*\(Reset - Dossier without Prompt, 4CC4B507448BA2E0365EEA8AAE52FABE\)/)
  })

  it('a template constant referenced without an open helper (BCIN-7306_11 shape) is a candidate, not the object', () => {
    const files = fixtureFiles()
    const text = "import * as reportConstants from '../../constants/report.js';\ndescribe('d', () => {\n  it('[TC1] t', async () => {\n    await dossierCreator.createNewReport();\n    await dossierCreator.selectTemplate(reportConstants.UIReportProductWithPageBy.name);\n  });\n});\n"
    const prog = buildProgram({ files: { ...files, 'tests/wdio/specs/regression/x.spec.js': text }, sha8: SHA8, specRoot: SPEC_ROOT })
    const out = objectsOf('tests/wdio/specs/regression/x.spec.js', 'TC1', prog)
    expect(out.object.guid).toEqual({ unresolved: 'no open/edit helper call in the it block; first referenced constant: report.UIReportProductWithPageBy (r01-UI.products sales with page by, 3BD964B01F4D3233EA24C095FC4B4EB1) — not confirmed as the opened object' })
    expect(out.project.guid).toEqual({ unresolved: "no open/edit helper call in the it block; first referenced constant: report.tutorialProject (MicroStrategy Tutorial, B7CA92F04B9FAE8D941C3E9B7E0CD754) — not confirmed as the opened object's project" })
  })

  it('create helper without a projectId: the page-object default project, no object', () => {
    const out = objectsOf(SPECS.menubar, 'TC85654')
    expect(out.project.guid).toEqual({ value: 'B628A31F11E7BD953EAE0080EF0583BD', source: `spec:tests/wdio/pageObjects/library/LibraryPage.js@${SHA8}:L31` })
    expect(out.project.name.unresolved).toBe('need a project constant with id B628A31F11E7BD953EAE0080EF0583BD and a name')
    expect(out.object.guid).toEqual({ unresolved: 'create-new path (createNewReportByUrl): no existing object' })
    expect(out.open).toMatchObject({ method: 'createNewReportByUrl', line: 38 })
  })

  it('a constant the module does not export stays unresolved, naming the expression', () => {
    const out = objectsOf(SPECS.dnd, 'TC99679_03')
    expect(out.object.guid).toEqual({ unresolved: 'need reportConstants.NotInTheConstantsModule.id (NotInTheConstantsModule is not exported by tests/wdio/constants/report.js)' })
    expect(out.project.guid).toEqual({ unresolved: 'need reportConstants.NotInTheConstantsModule.project.id (NotInTheConstantsModule is not exported by tests/wdio/constants/report.js)' })
  })
})

const X = 'tests/wdio/specs/x.spec.js'
const inline = (body, extra = '') => buildProgram({
  files: { [X]: `${extra}describe('d', () => {\n  it('[TC1] t', async () => {\n${body}\n  });\n});\n` },
  sha8: SHA8,
  specRoot: SPEC_ROOT,
})

describe('resolveObjects never guesses a GUID', () => {
  it('a non-GUID id is unresolved with the value named', () => {
    const prog = inline("    await libraryPage.editReportByUrl({ projectId: r.project.id, dossierId: r.id });", "const r = { id: 'not-a-guid', name: 'R', project: { id: 'B7CA92F04B9FAE8D941C3E9B7E0CD754', name: 'P' } };\n")
    const out = objectsOf(X, 'TC1', prog)
    expect(out.object.guid).toEqual({ unresolved: 'need r.id: "not-a-guid" is not a 32-hex GUID' })
    expect(out.project.guid.value).toMatch(GUID_PATTERN)
  })

  it('a runtime receipt is unresolved', () => {
    const prog = inline("    const receipt = await copyReport();\n    await libraryPage.editReportByUrl({ projectId: receipt.projectId, dossierId: receipt.id });")
    const out = objectsOf(X, 'TC1', prog)
    expect(out.object.guid.unresolved).toMatch(/^need receipt\.id \(.*runtime/)
    expect(out.project.guid.unresolved).toMatch(/^need receipt\.projectId \(.*runtime/)
  })

  it('no it block for the TC: every field unresolved with that reason', () => {
    const out = objectsOf(X, 'TC404', inline(''))
    expect(out.object.guid).toEqual({ unresolved: `need the it block for [TC404] in ${X}` })
    expect(out.project.name).toEqual({ unresolved: `need the it block for [TC404] in ${X}` })
  })

  it('a helper with no learnable URL shape and no projectId argument names the helper', () => {
    const out = objectsOf(X, 'TC1', inline('    await libraryPage.openCustomAppById({ id: appId });'))
    expect(out.object.guid).toEqual({ unresolved: 'need the project and object opened by openCustomAppById (no app/ URL template for it in the page objects read; argument has no projectId)' })
    expect(out.open).toMatchObject({ method: 'openCustomAppById' })
  })

  it('nothing referenced: unresolved naming what is missing', () => {
    const out = objectsOf(X, 'TC1', inline('    await reportToolbar.switchToDesignMode();'))
    expect(out.object.guid.unresolved).toBe('need an open/edit helper call or a constant shaped { id, name, project } in the it block for [TC1]')
  })
})

// TC97485_18 shape (reportUndoRedo, 2026-11-21): the it block opens nothing; its beforeEach does.
const H = 'tests/wdio/specs/regression/h.spec.js'
const OTHER = "const other = { id: '99DCD77DDE4C75E5E82C14B55C2998A5', name: 'Other', project: reportConstants.tutorialProject };\n"
const hookSpec = (itBody, describeHead = '') => buildProgram({
  files: {
    ...fixtureFiles(),
    [H]: "import * as reportConstants from '../../constants/report.js';\ndescribe('d', () => {\n" + describeHead +
      '  beforeAll(async () => { await loginPage.login(reportConstants.reportUser); });\n' +
      '  beforeEach(async () => {\n' +
      '    await libraryPage.editReportByUrl({ projectId: reportConstants.tutorialProject.id, dossierId: reportConstants.UIReportProductWithPageBy.id });\n' +
      '    await reportToolbar.switchToDesignMode();\n' +
      '  });\n' +
      `  it('[TC1] t', async () => {\n${itBody}\n  });\n});\n`,
  },
  sha8: SHA8,
  specRoot: SPEC_ROOT,
})

describe('resolveObjects: an open call in a before hook', () => {
  it('the beforeEach open helper call gives the project and object, and the open records its hook', () => {
    const out = objectsOf(H, 'TC1', hookSpec('    await reportTOC.switchToFormatPanel();'))
    expect(out.object).toEqual({
      guid: { value: '3BD964B01F4D3233EA24C095FC4B4EB1', source: 'constant:report.UIReportProductWithPageBy.id' },
      name: { value: 'r01-UI.products sales with page by', source: 'constant:report.UIReportProductWithPageBy.name' },
    })
    expect(out.project.guid).toEqual({ value: 'B7CA92F04B9FAE8D941C3E9B7E0CD754', source: 'constant:report.tutorialProject.id' })
    expect(out.open).toMatchObject({ method: 'editReportByUrl', line: 5, hook: { line: 4 } })
  })

  it('an open helper call in the it block wins over the hook', () => {
    const out = objectsOf(H, 'TC1', hookSpec('    await libraryPage.openReportByUrl({ projectId: other.project.id, documentId: other.id });', OTHER))
    expect(out.object.guid).toEqual({ value: '99DCD77DDE4C75E5E82C14B55C2998A5', source: `spec:${H}@${SHA8}:L3` })
    expect(out.open).toMatchObject({ method: 'openReportByUrl', line: 10 })
    expect(out.open.hook).toBeUndefined()
  })

  it('the hook open call wins over a constant the it block only references', () => {
    const out = objectsOf(H, 'TC1', hookSpec('    await dossierCreator.selectTemplate(other.name);', OTHER))
    expect(out.object.guid).toEqual({ value: '3BD964B01F4D3233EA24C095FC4B4EB1', source: 'constant:report.UIReportProductWithPageBy.id' })
    expect(out.open).toMatchObject({ method: 'editReportByUrl', hook: { line: 5 } })
  })

  it('the innermost describe hook wins, evaluated in its own scope', () => {
    const inner = "  describe('inner', () => {\n    const mine = other;\n    beforeEach(async () => { await libraryPage.openReportByUrl({ projectId: mine.project.id, documentId: mine.id }); });\n  });\n"
    const text = "import * as reportConstants from '../../constants/report.js';\ndescribe('d', () => {\n" + OTHER +
      "  beforeEach(async () => { await libraryPage.editReportByUrl({ projectId: reportConstants.tutorialProject.id, dossierId: reportConstants.UIReportProductWithPageBy.id }); });\n" +
      inner.replace('  });\n', "    it('[TC1] t', async () => { await reportTOC.switchToFormatPanel(); });\n  });\n") + '});\n'
    const prog = buildProgram({ files: { ...fixtureFiles(), [H]: text }, sha8: SHA8, specRoot: SPEC_ROOT })
    const out = objectsOf(H, 'TC1', prog)
    expect(out.object.guid.value).toBe('99DCD77DDE4C75E5E82C14B55C2998A5')
    expect(out.open).toMatchObject({ method: 'openReportByUrl', line: 7, hook: { line: 7 } })
  })
})
