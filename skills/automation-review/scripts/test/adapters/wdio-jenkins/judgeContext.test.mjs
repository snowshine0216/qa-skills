import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../../lib/qa-review/index.mjs'
import { judgeContext } from '../../../lib/adapters/wdio-jenkins/judgeContext.mjs'
import { fixtureSpecSources, SPECS } from './resolve/fixtureSources.mjs'

const specSources = fixtureSpecSources()
const SOURCES = Object.fromEntries(Object.values(specSources.files).map((f) => [f.file, f.text]))
const fileOf = (path) => specSources.files[path].file
const PO = 'tests/wdio/pageObjects/report/reportEditor/ReportMenubar.js'

const kase = (refs) => ({
  tcId: 'TC85654',
  excerpt: '[TC85654] Test report menubar:\n  ✗ run_1',
  attempts: [{ n: 1, outcome: 'failed', message: 'The report editor format panel exist should be true, while we get false' }],
  signals: [{ id: 'assertion-data', evidence: 'console:L28' }],
  title: resolved('Test report menubar', 'console:L26'),
  spec: resolved(SPECS.menubar, 'console:L5'),
  account: { user: resolved('tqmsuser', 'constant:report.reportUser.username'), password: resolved('hunter2-secret', 'constant:report.reportUser.password', { secret: true }), ciUser: resolved('ci', 'console:L9'), webServerUser: unresolved('no env line') },
  baseUrl: resolved('https://lib.example/', 'console:L9'),
  project: { name: unresolved('need a project constant'), guid: resolved('B628A31F11E7BD953EAE0080EF0583BD', 'spec:x@7989aecb:L31') },
  object: { name: unresolved('create-new path'), guid: unresolved('create-new path (createNewReportByUrl): no existing object') },
  openUrl: unresolved('need object.guid'),
  server: { libraryVersion: unresolved('none'), iServerVersion: unresolved('none') },
  testRepo: { repo: unresolved('x'), commit: resolved('7989aecb4670f49ea5afc42c7b54cf20c2dbc9d4', 'console:L3') },
  actions: resolved(['libraryPage.createNewReportByUrl({})', "reportMenubar.clickMenuItem('File')"], 'spec:x@7989aecb:L36'),
  expected: resolved('The File menu should list Close (toBe(true))', 'spec:x@7989aecb:L36'),
  actual: unresolved('not extracted yet (judgment)'),
  specRefs: refs,
})

const REFS = {
  itBlock: { path: SPECS.menubar, file: fileOf(SPECS.menubar), from: 36, to: 50 },
  helpers: [{ path: PO, file: fileOf(PO), fn: 'ReportMenubar.clickMenuItem', from: 35, to: 39 }],
}
const titled = (sections, prefix) => sections.filter((s) => s.title.startsWith(prefix))

describe('judgeContext', () => {
  it('includes the excerpt, attempts, signals, the it block and the helper bodies with line numbers', () => {
    const out = judgeContext(kase(REFS), SOURCES)
    expect(out.map((s) => s.title)).toEqual([
      'Console excerpt', 'Attempts', 'Signals',
      `it block (${SPECS.menubar}:L36-L50)`,
      `Helper ReportMenubar.clickMenuItem (${PO}:L35-L39)`,
      'Resolved fields', 'Unresolved fields',
    ])
    const itBody = titled(out, 'it block')[0].body.split('\n')
    expect(itBody[0]).toBe("36 |     it('[TC85654] Test report menubar', async () => {")
    expect(itBody).toHaveLength(15)
    expect(titled(out, 'Helper')[0].body).toContain('37 |         await item.click();')
  })

  it('lists resolved fields with sources and unresolved fields with reasons, never a secret value', () => {
    const out = judgeContext(kase(REFS), SOURCES)
    const text = JSON.stringify(out)
    expect(text).not.toContain('hunter2-secret')
    expect(titled(out, 'Resolved fields')[0].body).toContain('account.user: tqmsuser [constant:report.reportUser.username]')
    expect(titled(out, 'Resolved fields')[0].body).toContain('account.password: (secret) [constant:report.reportUser.password]')
    expect(titled(out, 'Resolved fields')[0].body).toContain("actions: libraryPage.createNewReportByUrl({}); reportMenubar.clickMenuItem('File')")
    expect(titled(out, 'Unresolved fields')[0].body).toContain('object.guid: create-new path (createNewReportByUrl): no existing object')
  })

  it('is bounded: it block ≤ 200 lines, helpers ≤ 5 of ≤ 60 lines each', () => {
    const long = Array.from({ length: 500 }, (_, i) => `line ${i + 1}`).join('\n')
    const sources = { 'evidence/_spec/x/long.js': long }
    const helpers = Array.from({ length: 7 }, (_, i) => ({ path: `long${i}.js`, file: 'evidence/_spec/x/long.js', fn: `f${i}`, from: 1, to: 300 }))
    const out = judgeContext(kase({ itBlock: { path: 'long.js', file: 'evidence/_spec/x/long.js', from: 1, to: 500 }, helpers }), sources)
    expect(titled(out, 'it block')[0].body.split('\n')).toHaveLength(200)
    expect(titled(out, 'Helper')).toHaveLength(5)
    expect(titled(out, 'Helper').every((s) => s.body.split('\n').length === 60)).toBe(true)
  })

  it('scrubs every password literal passed to a login or credential call in the it block and helpers', () => {
    const spec = [
      "it('[TC1] two logins', async () => {",
      "  await loginPage.login('admin', 'adminPw1');",
      '  await libraryPage.logout();',
      '  await loginPage.login("tester", "testerPw2", { remember: true });',
      '  await api.setCredentials(user, `tmplPw3`);',
      '});',
    ].join('\n')
    const helper = ['async loginAs() {', "  return this.login({ username: 'x', password: 'helperPw4' });", '}'].join('\n')
    const sources = { 'evidence/_spec/x/a.spec.js': spec, 'evidence/_spec/x/h.js': helper }
    const refs = {
      itBlock: { path: 'a.spec.js', file: 'evidence/_spec/x/a.spec.js', from: 1, to: 6 },
      helpers: [{ path: 'h.js', file: 'evidence/_spec/x/h.js', fn: 'Page.loginAs', from: 1, to: 3 }],
    }
    const out = judgeContext(kase(refs), sources)
    const text = JSON.stringify(out)
    for (const pw of ['adminPw1', 'testerPw2', 'tmplPw3', 'helperPw4']) expect(text).not.toContain(pw)
    const itBody = titled(out, 'it block')[0].body.split('\n')
    expect(itBody).toHaveLength(6)
    expect(itBody[1]).toBe("2 |   await loginPage.login('admin', '***');")
    expect(itBody[3]).toBe('4 |   await loginPage.login("tester", "***", { remember: true });')
    expect(titled(out, 'Helper')[0].body).toContain("password: '***'")
  })

  it('without spec sources or refs: no source sections, the rest still present', () => {
    expect(judgeContext(kase(REFS)).map((s) => s.title)).toEqual(['Console excerpt', 'Attempts', 'Signals', 'Resolved fields', 'Unresolved fields'])
    expect(judgeContext({ ...kase(undefined), signals: [] }, SOURCES).map((s) => s.title)).toEqual(['Console excerpt', 'Attempts', 'Resolved fields', 'Unresolved fields'])
  })
})
