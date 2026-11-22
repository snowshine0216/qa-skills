// SPEC-hand-check F1 shape (b): a custom app the script creates over REST before opening it
// becomes a packet setup step (and a cleanup step when the script deletes it). Fixtures: the
// web-dossier m2021 shapes in fixtures/m2021-customapp.
import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../../lib/qa-review/index.mjs'
import { programOf, resolveSpecFields } from '../../../../lib/adapters/wdio-jenkins/resolve/index.mjs'
import { CUSTOM_APP_BODY_MODULE, SETUP_RECIPES } from '../../../../lib/adapters/wdio-jenkins/resolve/setup.mjs'
import { CUSTOMAPP_DIR, SHA8, SPEC_ROOT, fixtureFiles, fixtureSpecSources } from './fixtureSources.mjs'

const TOOLBAR = 'tests/wdio/specs/regression/customapp/CustomAppShowToolBar.spec.js'
const OTHERS = 'tests/wdio/specs/regression/customapp/CustomApp_Others.spec.js'
const PER_BUILD = 'tests/wdio/specs/regression/customapp/CustomApp_perBuild.spec.js'
const INFO = 'tests/wdio/constants/customApp/info.js'
const ENV = Object.freeze({
  baseUrl: resolved('https://lib.example/MicroStrategyLibrary/', 'console:L349'),
  ciUser: resolved('ci_user', 'console:L349'),
  password: unresolved('none', { secret: true }),
})
const sources = fixtureSpecSources(fixtureFiles(CUSTOMAPP_DIR))
const program = programOf(sources, SPEC_ROOT)
const fieldsOf = (specPath, tcId) => resolveSpecFields({ program, specSources: sources, specPath: resolved(specPath, 'console:L1'), tcId, frames: [], env: ENV })
const at = (path, line) => `spec:${path}@${SHA8}:L${line}`
const DELETE = (path, line) => [{ recipe: 'custom-app.delete', args: {}, source: at(path, line) }]

describe('setup recipes known to the resolver', () => {
  it('are the closed set: the custom-app pair and the runtime REST copy pair (clarified 2026-11-22)', () => {
    expect(SETUP_RECIPES).toEqual(['custom-app.create', 'custom-app.delete', 'object.copy', 'object.delete'])
    expect(CUSTOM_APP_BODY_MODULE).toBe('constants/customApp/customAppBody.js')
  })
})

// Clarified (2026-11-22): the body may come from any body builder a constants/customApp/ module exports
// (a function named get…Body…), not only getCustomAppBody.
describe('resolveSpecFields: other custom-app body builders', () => {
  const REMOVE_INFO = [
    "export const mstrUser = { credentials: { username: 'mstr1', password: '***' } };",
    'export function getRemoveObjectsCustomAppBody({ name, dropZoneRemoveFromReportByDefault }) { return { name, reportSettings: { dropZoneRemoveFromReportByDefault } }; }',
    'export function removeAllObjects({ name }) { return { name }; }',
  ].join('\n')
  const synthetic = (call) => {
    const SPEC = 'tests/wdio/specs/regression/customapp/Builder.spec.js'
    const text = [
      "import { mstrUser, getRemoveObjectsCustomAppBody, removeAllObjects } from '../../../constants/customApp/info.js';",
      "import createCustomApp from '../../../api/customApp/createCustomApp.js';",
      "describe('b', () => {",
      '    let { libraryPage } = browsers.pageObj1;',
      "    it('[TC10003] builder', async () => {",
      `        const id = await createCustomApp({ credentials: mstrUser.credentials, customAppInfo: ${call} });`,
      '        await libraryPage.openCustomAppById({ id });',
      '    });',
      '});',
    ].join('\n')
    const own = fixtureSpecSources({ ...fixtureFiles(CUSTOMAPP_DIR), [INFO]: REMOVE_INFO, [SPEC]: text })
    return resolveSpecFields({ program: programOf(own, SPEC_ROOT), specSources: own, specPath: resolved(SPEC, 'console:L1'), tcId: 'TC10003', frames: [], env: ENV })
  }

  it('a literal call of an exported get…Body… function is the call form with its own name and module', () => {
    const out = synthetic("getRemoveObjectsCustomAppBody({ name: 'auto_x', dropZoneRemoveFromReportByDefault: true })")
    expect(out.setup[0].args.body).toEqual({ call: 'getRemoveObjectsCustomAppBody', module: INFO, args: { name: 'auto_x', dropZoneRemoveFromReportByDefault: true } })
  })

  it('a function not named like a body builder gives no setup step', () => {
    expect(synthetic("removeAllObjects({ name: 'auto_x' })").setup).toBeUndefined()
  })
})

describe('resolveSpecFields: setup / cleanup steps (shape b)', () => {
  it('TC76714: a literal getCustomAppBody call held by a local of the it block', () => {
    const out = fieldsOf(TOOLBAR, 'TC76714')
    expect(out.setup).toEqual([{
      recipe: 'custom-app.create',
      args: {
        body: {
          call: 'getCustomAppBody',
          module: `${SPEC_ROOT}/${CUSTOM_APP_BODY_MODULE}`,
          args: { version: 'v1', name: 'autoLibraryHomeDisableAll', iconsHomeLibrary: [], iconsHomeDocument: [], sidebarsHomeLibrary: ['all', 'favorites', 'recents', 'my_groups'] },
        },
      },
      source: at(TOOLBAR, 48),
    }])
    expect(out.cleanup).toEqual(DELETE(TOOLBAR, 28))
    expect(out.openUrl.unresolved).toMatch(/object\.guid/)
  })

  it('TC78888: same shape, other body', () => {
    const out = fieldsOf(TOOLBAR, 'TC78888')
    expect(out.setup[0].args.body.args).toEqual({
      version: 'v1', name: 'autoLibraryHomeDisableFavorite',
      iconsHomeDocument: ['table_of_contents', 'bookmarks', 'reset', 'filters', 'comments', 'share'],
      sidebarsHomeLibrary: ['all', 'recents', 'my_groups'],
    })
    expect(out.setup[0].source).toBe(at(TOOLBAR, 69))
  })

  it('TC76711: created in beforeAll from a describe-level body with a template literal of constants', () => {
    const out = fieldsOf(TOOLBAR, 'TC76711')
    expect(out.setup[0].source).toBe(at(TOOLBAR, 21))
    expect(out.setup[0].args.body.args).toEqual({
      version: 'v1', name: 'autoDossierHomeShowToolbar', dossierMode: 1,
      url: '/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/178DCBD847C2F4FD029DE69A220ACB66',
    })
  })

  it('TC90192_04: a constants export holding getCustomAppBody with runtime args is evaluated by export', () => {
    const out = fieldsOf(OTHERS, 'TC90192_04')
    expect(out.setup).toEqual([{ recipe: 'custom-app.create', args: { body: { export: 'disableNewDossier', module: INFO } }, source: at(OTHERS, 26) }])
    expect(out.cleanup).toEqual(DELETE(OTHERS, 17))
  })

  it('a constants export with literal args is the call form, the module from its own import', () => {
    const out = fieldsOf(OTHERS, 'TC90192_98')
    expect(out.setup[0].args.body).toEqual({
      call: 'getCustomAppBody', module: `${SPEC_ROOT}/${CUSTOM_APP_BODY_MODULE}`,
      args: { version: 'v1', name: 'autoLibraryHomeDisableRecent', sidebarsHomeLibrary: ['all', 'favorites', 'default_groups', 'my_groups', 'options'] },
    })
  })

  it('a body built at runtime gives no setup step (a tool gap)', () => {
    const out = fieldsOf(TOOLBAR, 'TC76799_99')
    expect(out.setup).toBeUndefined()
    expect(out.cleanup).toBeUndefined()
  })

  it('an id resolved from the script needs no setup', () => {
    expect(fieldsOf(PER_BUILD, 'TC82384').setup).toBeUndefined()
  })
})

// Coordinator decision 2 (2026-11-21): plain member assignments of literal values (or constants the
// evaluator resolves) between the body's declaration and the create call are applied in source order
// (recorded as `assignments` on the body); any other change keeps the refusal (no setup, tool gap).
describe('resolveSpecFields: a body changed after its declaration (decision 2)', () => {
  const PPT = 'tests/wdio/specs/regression/customapp/CustomApp_PPT_AddsIn.spec.js'
  const BODY = { call: 'getCustomAppBody', module: `${SPEC_ROOT}/${CUSTOM_APP_BODY_MODULE}`, args: { version: 'v1', name: 'auto_PPT_Adds_in_test_LH' } }

  it('TC89557_01: the literal assignments are recorded on the body, in source order, with their lines', () => {
    const out = fieldsOf(PPT, 'TC89557_01')
    expect(out.setup).toEqual([{
      recipe: 'custom-app.create',
      args: {
        body: {
          ...BODY,
          assignments: [
            { path: ['homeScreen', 'homeLibrary', 'contentBundleIds'], value: ['2A026748A44410F3A72FF89BF2B0FFFC'], source: at(PPT, 21) },
            { path: ['homeScreen', 'homeLibrary', 'showAllContents'], value: true, source: at(PPT, 22) },
          ],
        },
      },
      source: at(PPT, 27),
    }])
    expect(out.cleanup).toEqual(DELETE(PPT, 32))
  })

  it.each([
    ['TC89557_91', 'an assignment inside a condition'],
    ['TC89557_92', 'a value computed at runtime'],
    ['TC89557_93', 'a method call on the body'],
    ['TC89557_94', 'a computed key'],
    ['TC89557_95', 'an assignment after the create call'],
  ])('%s: %s keeps the refusal (no setup step)', (tcId) => {
    const out = fieldsOf(PPT, tcId)
    expect(out.setup).toBeUndefined()
    expect(out.openUrl.unresolved).toMatch(/object\.guid/)
  })

  it('a literal assignment in the it block before the create call is applied too', () => {
    const MUTATED = 'tests/wdio/specs/regression/customapp/Mutated.spec.js'
    const text = [
      "import * as customApp from '../../../constants/customApp/customAppBody.js';",
      "import createCustomApp from '../../../api/customApp/createCustomApp.js';",
      "describe('m', () => {",
      '    let { libraryPage } = browsers.pageObj1;',
      "    it('[TC10001] mutated body', async () => {",
      "        let body = customApp.getCustomAppBody({ version: 'v1', name: 'm' });",
      "        body.name = 'changed';",
      '        const id = await createCustomApp({ credentials: {}, customAppInfo: body });',
      '        await libraryPage.openCustomAppById({ id });',
      '    });',
      '});',
    ].join('\n')
    const own = fixtureSpecSources({ ...fixtureFiles(CUSTOMAPP_DIR), [MUTATED]: text })
    const out = resolveSpecFields({ program: programOf(own, SPEC_ROOT), specSources: own, specPath: resolved(MUTATED, 'console:L1'), tcId: 'TC10001', frames: [], env: ENV })
    expect(out.setup[0].args.body.assignments).toEqual([{ path: ['name'], value: 'changed', source: at(MUTATED, 7) }])
  })
})

// F1d (2026-11-20): the setup call's own `credentials` argument is the account hand-setup logs in
// with (the script creates the app as consts.mstrUser while the case logs in as consts.appUser).
describe('resolveSpecFields: the setup account (F1d)', () => {
  const synthetic = (credentials) => {
    const SPEC = 'tests/wdio/specs/regression/customapp/SetupAccount.spec.js'
    const text = [
      "import * as consts from '../../../constants/customApp/info.js';",
      "import createCustomApp from '../../../api/customApp/createCustomApp.js';",
      "describe('s', () => {",
      '    let { loginPage, libraryPage } = browsers.pageObj1;',
      "    it('[TC10002] setup account', async () => {",
      '        await loginPage.login(consts.appUser.credentials);',
      `        const id = await createCustomApp({ credentials: ${credentials}, customAppInfo: consts.libraryHomeDisableRecent });`,
      '        await libraryPage.openCustomAppById({ id });',
      '    });',
      '});',
    ].join('\n')
    const own = fixtureSpecSources({ ...fixtureFiles(CUSTOMAPP_DIR), [SPEC]: text })
    return resolveSpecFields({ program: programOf(own, SPEC_ROOT), specSources: own, specPath: resolved(SPEC, 'console:L1'), tcId: 'TC10002', frames: [], env: ENV })
  }

  it('TC90192_04: the create call passes consts.mstrUser while the case logs in as consts.appUser', () => {
    const out = fieldsOf(OTHERS, 'TC90192_04')
    expect(out.user.value).toBe('app')
    expect(out.setupAccount.user.value).toBe('mstr1')
    expect(out.setupAccount.user).toEqual({ value: 'mstr1', source: 'constant:info.mstrUser.credentials.username' })
    expect(out.setupAccount.password).toMatchObject({ value: '***', secret: true })
  })

  it('TC76714, TC78888 and TC76711 (created in beforeAll) also create as consts.mstrUser', () => {
    for (const tc of ['TC76714', 'TC78888', 'TC76711']) expect(fieldsOf(TOOLBAR, tc).setupAccount.user.value).toBe('mstr1')
  })

  it('a credentials argument it cannot follow leaves the setup step with an unresolved account', () => {
    const out = synthetic('makeCredentials()')
    expect(out.setup).toHaveLength(1)
    expect(out.setupAccount.user.unresolved).toBe('need makeCredentials() (setup call credentials): makeCredentials() is computed at runtime')
  })

  it('the CI credentials are the console CI user, like the case login', () => {
    expect(synthetic('browsers.params.credentials').setupAccount.user).toEqual({ value: 'ci_user', source: 'derived:account.ciUser' })
  })

  it('no setup step, no setup account', () => {
    expect(fieldsOf(PER_BUILD, 'TC82384').setupAccount).toBeUndefined()
    expect(fieldsOf(TOOLBAR, 'TC76799_99').setupAccount).toBeUndefined()
  })
})
