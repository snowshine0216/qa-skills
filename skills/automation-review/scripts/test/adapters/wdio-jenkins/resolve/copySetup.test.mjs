// Clarified (2026-11-22): runtime REST copies. A TC that opens a per-case REST copy of a constant
// source (`copy = await copyOf(source, 'TC10')`, the helper calling `objectRest.copyObject(...)` on a
// `createOwnedObjectRestClient` client) under a custom app the script creates gets setup steps
// [custom-app.create, object.copy…], cleanup steps [object.delete, custom-app.delete] and an open
// template hand-setup composes. Fixtures: the saved afternoon:2026-11-21-2 sources (6f6f46b0).
import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { programOf, resolveSpecFields } from '../../../../lib/adapters/wdio-jenkins/resolve/index.mjs'
import { finalOpenUrl } from '../../../../lib/hand/setup/openUrl.mjs'
import { SPEC_ROOT, fixtureFiles, fixtureSpecSources } from './fixtureSources.mjs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', '6f6f46b0-removeobjects')
const FOLDER = 'tests/wdio/specs/regression/reportEditor/reportRemoveObjects'
const MODE = `${FOLDER}/ReportEditor_removeObjects_reportMode.spec.js`
const CONTEXT = `${FOLDER}/ReportEditor_removeObjects_appContext.spec.js`
const INFO = 'tests/wdio/constants/customApp/info.js'
const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const FOLDER_ID = '5D078F27E34F3FA2F407DBAD10C111E5'
const NO_DEPS = '0DAA9C668B4921FB3172AC883B4CC147'
const DEPENDENTS = '028C001A4645A59FE710A4B317CBFB74'
const BASE = 'https://lib.example/MicroStrategyLibrary/'
const ENV = Object.freeze({ baseUrl: resolved(BASE, 'console:L1'), ciUser: resolved('ci_user', 'console:L1'), password: unresolved('none', { secret: true }) })

const files = fixtureFiles(DIR)
const sources = fixtureSpecSources(files)
const at = (path, line) => `spec:${path}@${sources.sha8}:L${line}`
const fieldsIn = (own, specPath, tcId) => resolveSpecFields({ program: programOf(own, SPEC_ROOT), specSources: own, specPath: resolved(specPath, 'console:L1'), tcId, frames: [], env: ENV })
const fieldsOf = (specPath, tcId) => fieldsIn(sources, specPath, tcId)

const appStep = (path, line) => ({
  recipe: 'custom-app.create',
  account: 'setup',
  args: { as: 'reportModeAppId', body: { call: 'getRemoveObjectsCustomAppBody', module: INFO, args: { name: 'auto_BCIN6386_reportMode', dropZoneRemoveFromReportByDefault: true } } },
  source: at(path, line),
})
const copyStep = ({ path, line, as, sourceId, sourceName, suffix, open }) => ({
  recipe: 'object.copy',
  account: 'case',
  args: { as, sourceId, sourceName, numericType: 3, projectId: PROJECT, folderId: FOLDER_ID, name: { text: `${sourceName}_${suffix}_`, epochMs: true }, ...(open ? { open } : {}) },
  source: at(path, line),
})

describe('runtime REST copies: BCIN-6386_10 (report mode, opened through editInReportMode)', () => {
  const out = fieldsOf(MODE, 'BCIN-6386_10')

  it('creates the report-mode app with the getRemoveObjectsCustomAppBody body, then each copy the it block makes', () => {
    expect(out.setup).toEqual([
      appStep(MODE, 127),
      copyStep({ path: MODE, line: 285, as: 'noDeps', sourceId: NO_DEPS, sourceName: 'RPT_BCIN6386_NoDeps', suffix: 'TC10', open: { app: 'reportModeAppId', projectId: PROJECT, suffix: '' } }),
      copyStep({ path: MODE, line: 286, as: 'noDepsCm', sourceId: NO_DEPS, sourceName: 'RPT_BCIN6386_NoDeps', suffix: 'TC10cm' }),
      copyStep({ path: MODE, line: 287, as: 'viewFiltered', sourceId: DEPENDENTS, sourceName: 'RPT_BCIN6386_Standard', suffix: 'TC10vf' }),
    ])
  })

  it('cleans up the copies (afterEach deleteObject), then the app (afterAll deleteCustomAppList)', () => {
    expect(out.cleanup).toEqual([
      { recipe: 'object.delete', account: 'case', args: {}, source: at(MODE, 153) },
      { recipe: 'custom-app.delete', account: 'setup', args: {}, source: at(MODE, 164) },
    ])
  })

  it('the app is created as mstrUser (setup account); the copies as the client credentials, the case account', () => {
    expect(out.user.value).toBe('app')
    expect(out.setupAccount.user.value).toBe('mstr1')
  })

  it('the open URL stays unresolved in the case and is composed from the setup outputs', () => {
    expect(out.openUrl.unresolved).toMatch(/object\.guid/)
    const results = [{ id: 'A'.repeat(32) }, { id: 'C'.repeat(32) }, { id: 'D'.repeat(32) }, { id: 'E'.repeat(32) }]
    expect(finalOpenUrl(BASE, out.setup, results)).toBe(`${BASE}app/config/${'A'.repeat(32)}/${PROJECT}/${'C'.repeat(32)}`)
  })
})

describe('runtime REST copies: BCIN-6386_32 (app context, opens copyB in the default app first)', () => {
  const out = fieldsOf(CONTEXT, 'BCIN-6386_32')

  it('creates the app the it block uses (not the unused grid app) and both copies; copyB is the opened one', () => {
    expect(out.setup).toEqual([
      appStep(CONTEXT, 137),
      copyStep({ path: CONTEXT, line: 322, as: 'copyA', sourceId: DEPENDENTS, sourceName: 'RPT_BCIN6386_Standard', suffix: 'TC32a' }),
      copyStep({ path: CONTEXT, line: 323, as: 'copyB', sourceId: DEPENDENTS, sourceName: 'RPT_BCIN6386_Standard', suffix: 'TC32b', open: { app: null, projectId: PROJECT, suffix: '' } }),
    ])
    expect(out.cleanup.map((s) => [s.recipe, s.source])).toEqual([['object.delete', at(CONTEXT, 170)], ['custom-app.delete', at(CONTEXT, 181)]])
  })

  it('openDossierById without applicationId opens app/<project>/<copy>', () => {
    const results = [{ id: 'A'.repeat(32) }, { id: 'B'.repeat(32) }, { id: 'C'.repeat(32) }]
    expect(finalOpenUrl(BASE, out.setup, results)).toBe(`${BASE}app/${PROJECT}/${'C'.repeat(32)}`)
  })
})

// Synthetic variants of the same file: the shapes that do and do not resolve.
describe('runtime REST copies: other shapes', () => {
  const SYN = `${FOLDER}/Synthetic_copies.spec.js`
  const synthetic = (lines) => fieldsIn(fixtureSpecSources({ ...files, [SYN]: [
    "import * as reportConstants from '../../../../constants/report.js';",
    "import { appUser, mstrUser } from '../../../../constants/customApp/info.js';",
    "import { createOwnedObjectRestClient } from '../../../../api/objectManagement/ownedObjectRest.js';",
    "import { copyFolder, noDepsReport } from './objects.js';",
    "describe('s', () => {",
    '    const { loginPage, libraryPage } = browsers.pageObj1;',
    '    const project = reportConstants.tutorialProject;',
    '    let objectRest;',
    '    const copyOf = async (source, caseSuffix) => {',
    '        const copy = await objectRest.copyObject({ id: source.id, numericType: 3, name: `${source.name}_${caseSuffix}`, folderId: copyFolder.id });',
    '        return { id: copy.id };',
    '    };',
    '    beforeAll(async () => {',
    '        objectRest = createOwnedObjectRestClient({ baseUrl: browser.options.baseUrl, credentials: mstrUser.credentials, projectId: project.id });',
    '        await loginPage.login(appUser.credentials);',
    '    });',
    ...lines,
    '});',
  ].join('\n') }), SYN, 'TC1')

  it('editReportByUrl opens <copy>/edit; a copy client with its own account and no app is the setup account; an exact name', () => {
    const out = synthetic([
      "    it('[TC1] edit', async () => {",
      "        const copy = await copyOf(noDepsReport, 'S1');",
      '        await libraryPage.editReportByUrl({ projectId: project.id, dossierId: copy.id });',
      '    });',
    ])
    expect(out.setup).toEqual([{
      recipe: 'object.copy',
      account: 'setup',
      args: { as: 'copy', sourceId: NO_DEPS, sourceName: 'RPT_BCIN6386_NoDeps', numericType: 3, projectId: PROJECT, folderId: FOLDER_ID, name: { text: 'RPT_BCIN6386_NoDeps_S1', epochMs: false }, open: { app: null, projectId: PROJECT, suffix: '/edit' } },
      source: at(SYN, 18),
    }])
    expect(out.setupAccount.user.value).toBe('mstr1')
    expect(out.cleanup).toBeUndefined()
    expect(finalOpenUrl(BASE, out.setup, [{ id: 'C'.repeat(32) }])).toBe(`${BASE}app/${PROJECT}/${'C'.repeat(32)}/edit`)
  })

  it('a copy of a source computed at runtime gives no setup step (a tool gap, never a guess)', () => {
    const out = synthetic([
      "    it('[TC1] runtime source', async () => {",
      "        const copy = await copyOf(await pickReport(), 'S1');",
      '        await libraryPage.openDossierById({ projectId: project.id, dossierId: copy.id });',
      '    });',
    ])
    expect(out.setup).toBeUndefined()
    expect(out.openUrl.unresolved).toMatch(/object\.guid/)
  })

  it('a later copy that does not resolve drops every copy step (all or nothing)', () => {
    const out = synthetic([
      "    it('[TC1] one bad copy', async () => {",
      "        const copy = await copyOf(noDepsReport, 'S1');",
      "        const other = await copyOf(somewhere.report, 'S2');",
      '        await libraryPage.openDossierById({ projectId: project.id, dossierId: copy.id });',
      '    });',
    ])
    expect(out.setup).toBeUndefined()
  })

  it('an open of an object the script did not copy gives no copy step', () => {
    const out = synthetic([
      "    it('[TC1] plain', async () => {",
      '        const report = await findReport();',
      '        await libraryPage.openDossierById({ projectId: project.id, dossierId: report.id });',
      '    });',
    ])
    expect(out.setup).toBeUndefined()
  })
})
