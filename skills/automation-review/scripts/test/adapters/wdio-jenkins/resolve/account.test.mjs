import { describe, it, expect } from 'vitest'
import { resolved } from '../../../../../../../lib/qa-review/index.mjs'
import { buildProgram, caseContext } from '../../../../lib/adapters/wdio-jenkins/resolve/context.mjs'
import { resolveAccount } from '../../../../lib/adapters/wdio-jenkins/resolve/account.mjs'
import { SHA8, SPECS, SPEC_ROOT, fixtureFiles } from './fixtureSources.mjs'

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

  it('a runtime credentials helper stays unresolved and names the expression', () => {
    const out = accountOf(SPECS.reset, 'TC56739')
    expect(out.user.unresolved).toMatch(/^need specConfiguration\.credentials \(login argument\): /)
    expect(out.user.unresolved).toMatch(/customCredentials\('_new'\) is computed at runtime/)
    expect(out.password).toBeNull()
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
