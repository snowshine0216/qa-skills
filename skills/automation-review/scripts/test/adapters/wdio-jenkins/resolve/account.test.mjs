import { describe, it, expect } from 'vitest'
import { resolved } from '../../../../../../../lib/qa-review/index.mjs'
import { buildProgram, caseContext } from '../../../../lib/adapters/wdio-jenkins/resolve/context.mjs'
import { resolveAccount } from '../../../../lib/adapters/wdio-jenkins/resolve/account.mjs'
import { LIBRARY_DIR, SHA8, SPECS, SPEC_ROOT, fixtureFiles } from './fixtureSources.mjs'

const program = buildProgram({ files: fixtureFiles(), sha8: SHA8, specRoot: SPEC_ROOT })
const CI_USER = resolved('ci_user', 'console:L12')
const accountOf = (specPath, tcId, prog = program) => resolveAccount(caseContext(prog, specPath, tcId), { ciUser: CI_USER })

describe('resolveAccount on real specs', () => {
  it.each([
    ['menubar beforeEach login(reportConstants.reportUser)', SPECS.menubar, 'TC85654', 'tqmsuser', 'constant:report.reportUser.username', 'constant:report.reportUser.password'],
    ['dnd beforeAll login(testUser) via a describe alias', SPECS.dnd, 'TC99679_01', 're_ui', 'constant:report.reportUICheckUser.username', 'constant:report.reportUICheckUser.password'],
    ['rendering same alias', SPECS.rendering, 'BCIN-9890_01', 're_ui', 'constant:report.reportUICheckUser.username', 'constant:report.reportUICheckUser.password'],
  ])('%s', (_, specPath, tcId, user, userSource, passwordSource) => {
    const out = accountOf(specPath, tcId)
    expect(out.user).toEqual({ value: user, source: userSource })
    expect(out.password).toEqual({ value: '', source: passwordSource, secret: true })
  })

  it('a credentials helper of the constants module with literal arguments resolves (F1h): CI user + suffix', () => {
    const out = accountOf(SPECS.reset, 'TC56739')
    expect(out.user).toEqual({ value: 'ci_user_new', source: `spec:tests/wdio/constants/index.js@${SHA8}:L16` })
    expect(out.password).toEqual({ value: '', source: `spec:tests/wdio/constants/index.js@${SHA8}:L17`, secret: true })
  })
})

// F1h: web-dossier m2021 `MainPage.spec.js` (TC23913) logs in with `{ ...customCredentials('_home') }.credentials`.
describe('resolveAccount: credentials helpers (F1h)', () => {
  const lib = buildProgram({ files: fixtureFiles(LIBRARY_DIR), sha8: SHA8, specRoot: SPEC_ROOT })
  const MAIN = 'tests/wdio/specs/regression/library/MainPage.spec.js'
  const SYNTH = 'tests/wdio/specs/regression/library/Synthetic_credentials.spec.js'
  const INDEX = `spec:tests/wdio/constants/index.js@${SHA8}`

  it('TC23913: the CI user with the helper\'s suffix, the default password from the helper', () => {
    const out = accountOf(MAIN, 'TC23913', lib)
    expect(out.user).toEqual({ value: 'ci_user_home', source: `${INDEX}:L10` })
    expect(out.password).toEqual({ value: '***', source: `${INDEX}:L11`, secret: true })
  })

  it('an unresolved CI user leaves the helper user unresolved, naming why', () => {
    const out = resolveAccount(caseContext(lib, MAIN, 'TC23913'), { ciUser: { unresolved: 'no CI user line' } })
    expect(out.user.unresolved).toMatch(/^need the CI user .*no CI user line/)
  })

  it('a password argument wins over the helper default', () => {
    const out = accountOf(SYNTH, 'TC23913_96', lib)
    expect(out.user.value).toBe('ci_user_given')
    expect(out.password).toEqual({ value: 'Given-***', source: `spec:${SYNTH}@${SHA8}:L8`, secret: true })
  })

  it('a helper with more than one return stays unresolved (computed at runtime)', () => {
    expect(accountOf(SYNTH, 'TC23913_97', lib).user.unresolved).toMatch(/branchyCredentials\('_b'\) is computed at runtime/)
  })
})

const inline = (text) => buildProgram({ files: { 'tests/wdio/specs/x.spec.js': text }, sha8: SHA8, specRoot: SPEC_ROOT })

describe('resolveAccount on inline shapes', () => {
  it('login(user, password) literals: the spec line, password secret', () => {
    const prog = inline("describe('d', () => {\n  it('[TC1] t', async () => {\n    await loginPage.login('u1', 'pw1');\n  });\n});\n")
    const out = accountOf('tests/wdio/specs/x.spec.js', 'TC1', prog)
    expect(out.user).toEqual({ value: 'u1', source: `spec:tests/wdio/specs/x.spec.js@${SHA8}:L3` })
    expect(out.password).toEqual({ value: 'pw1', source: `spec:tests/wdio/specs/x.spec.js@${SHA8}:L3`, secret: true })
  })

  it('login(browsers.params.credentials): the CI user, derived; password left to the env', () => {
    const prog = inline("describe('d', () => {\n  beforeAll(async () => { await pages.loginPage.login(browsers.params.credentials); });\n  it('[TC1] t', async () => {});\n});\n")
    const out = accountOf('tests/wdio/specs/x.spec.js', 'TC1', prog)
    expect(out.user).toEqual({ value: 'ci_user', source: 'derived:account.ciUser' })
    expect(out.password).toBeNull()
  })

  it('no login call: unresolved with the reason', () => {
    const prog = inline("describe('d', () => {\n  it('[TC1] t', async () => {});\n});\n")
    expect(accountOf('tests/wdio/specs/x.spec.js', 'TC1', prog).user).toEqual({ unresolved: 'need a loginPage.login call in the it block or its before hooks' })
  })
})
