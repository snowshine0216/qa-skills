// hand-setup end to end over a real temp run folder (SPEC-hand-check F1 shape (b)): the body is
// evaluated from the fixture copy of web-dossier's customAppBody.js with a stand-in lodash; the
// Library is a fake `fetch` (the network boundary). The password and the token never reach stdout,
// stderr or the log.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSetup } from '../../../lib/hand/setup/cli.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE_CONSTANTS = join(HERE, '../../adapters/wdio-jenkins/resolve/fixtures/m2021-customapp/tests/wdio/constants/customApp')
const PW = 'Pw-Setup-4471 x'
const TOKEN = 'TOKEN-998877'
const ID = '0A1B2C3D4E5F60718293A4B5C6D7E8F9'
const SLUG = 'c1'
const CREATE = { recipe: 'custom-app.create', args: { body: { call: 'getCustomAppBody', module: 'tests/wdio/constants/customApp/customAppBody.js', args: { version: 'v1', name: 'autoLibraryHomeDisableAll', iconsHomeLibrary: [] } } }, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L48' }
const DELETE = { recipe: 'custom-app.delete', args: {}, source: 'spec:tests/wdio/specs/a.spec.js@7c8d9e0f:L28' }
// Clarified 2026-11-22: runtime REST copies (fixtures of the saved afternoon:2026-11-21-2 sources).
const COPY_CONSTANTS = join(HERE, '../../adapters/wdio-jenkins/resolve/fixtures/6f6f46b0-removeobjects/tests/wdio/constants/customApp')
const SRC = '0DAA9C668B4921FB3172AC883B4CC147'
const PROJECT = 'B7CA92F04B9FAE8D941C3E9B7E0CD754'
const FOLDER = '5D078F27E34F3FA2F407DBAD10C111E5'
const COPIES = ['C1'.repeat(16), 'C2'.repeat(16)]
const APP_STEP = { recipe: 'custom-app.create', account: 'setup', args: { as: 'reportModeAppId', body: { call: 'getRemoveObjectsCustomAppBody', module: 'tests/wdio/constants/customApp/info.js', args: { name: 'auto_BCIN6386_reportMode', dropZoneRemoveFromReportByDefault: true } } }, source: 'spec:tests/wdio/specs/m.spec.js@7c8d9e0f:L127' }
const copyStepOf = (as, suffix, open) => ({ recipe: 'object.copy', account: 'case', args: { as, sourceId: SRC, sourceName: 'RPT_BCIN6386_NoDeps', numericType: 3, projectId: PROJECT, folderId: FOLDER, name: { text: `RPT_BCIN6386_NoDeps_${suffix}_`, epochMs: true }, ...(open ? { open } : {}) }, source: 'spec:tests/wdio/specs/m.spec.js@7c8d9e0f:L285' })
const COPY_SETUP = [APP_STEP, copyStepOf('noDeps', 'TC10', { app: 'reportModeAppId', projectId: PROJECT, suffix: '' }), copyStepOf('noDepsCm', 'TC10cm')]
const COPY_CLEANUP = [{ recipe: 'object.delete', account: 'case', args: {}, source: 'spec:tests/wdio/specs/m.spec.js@7c8d9e0f:L153' }, { ...DELETE, account: 'setup' }]

let root, run, out, err, requests
const sink = () => { let text = ''; return { write: (s) => { text += s }, text: () => text } }

const SETUP_USER = 'setup_user_91'
const SETUP_PW = 'Setup-Pw-6612 y'

// Security audit H1: `hand` pins the setup file in the secrets file (sha256 of its bytes + the trusted fields).
const pinOf = (text, file) => ({ sha256: createHash('sha256').update(text).digest('hex'), baseUrl: file.baseUrl, proxy: file.proxy, specFiles: file.specFiles, testRepo: file.testRepo })

const writeRun = ({ setup = [CREATE], cleanup = [DELETE], setupAccount, pin = (text, file) => pinOf(text, file), fileOver = {}, constants = FIXTURE_CONSTANTS } = {}) => {
  mkdirSync(join(run, 'hand', SLUG), { recursive: true })
  const file = { apiVersion: 'automation-review/v1', kind: 'HandSetup', caseId: 'case-1', baseUrl: 'https://lib.test/MicroStrategyLibrary/', proxy: null, specFiles: 'evidence/_spec/7c8d9e0f', testRepo: { path: join(root, 'repo'), specRoot: 'tests/wdio' }, setup, cleanup, ...fileOver }
  const text = JSON.stringify(file)
  writeFileSync(join(run, 'hand', SLUG, 'setup.json'), text)
  const setupFile = pin(text, file)
  mkdirSync(join(run, 'hand', 'secrets'), { recursive: true })
  writeFileSync(join(run, 'hand', 'secrets', `${SLUG}.json`), JSON.stringify({ caseId: 'case-1', user: 'qa_user', password: PW, ...(setupAccount ? { setupAccount } : {}), ...(setupFile ? { setupFile } : {}) }))
  chmodSync(join(run, 'hand', 'secrets', `${SLUG}.json`), 0o600)
  const saved = join(run, 'evidence', '_spec', '7c8d9e0f', 'tests', 'wdio', 'constants', 'customApp')
  mkdirSync(saved, { recursive: true })
  for (const name of ['customAppBody.js', 'info.js']) copyFileSync(join(constants, name), join(saved, name))
}

const writeLodash = () => {
  const dir = join(root, 'repo', 'tests', 'wdio', 'node_modules', 'lodash')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), '{ "name": "lodash", "main": "index.js" }\n')
  writeFileSync(join(dir, 'index.js'), 'module.exports = { cloneDeep: (v) => JSON.parse(JSON.stringify(v)) }\n')
}

const answer = (status, headers = {}) => new Response(null, { status, headers })
const library = (over = {}) => async (url, init) => {
  const u = new URL(url)
  requests.push({ path: `${u.pathname}${u.search}`, method: init.method, headers: init.headers, body: init.body === undefined ? null : String(init.body) })
  const route = `${init.method} ${u.pathname}`
  if (over[route]) return over[route]()
  if (route === 'POST /MicroStrategyLibrary/auth/login') return answer(204, { 'x-mstr-authtoken': TOKEN, 'set-cookie': 'JSESSIONID=abc; Path=/' })
  if (route === 'POST /MicroStrategyLibrary/api/v2/applications') return answer(204, { location: `/MicroStrategyLibrary/api/v2/applications/${ID}` })
  if (route === `DELETE /MicroStrategyLibrary/api/objects/${ID}`) return answer(204)
  if (route === `POST /MicroStrategyLibrary/api/objects/${SRC}/copy`) return new Response(JSON.stringify({ id: COPIES[requests.filter((r) => r.path.includes('/copy')).length - 1] }), { status: 201 })
  if (COPIES.some((c) => route === `DELETE /MicroStrategyLibrary/api/objects/${c}`)) return answer(204)
  if (route === 'POST /MicroStrategyLibrary/logout') return answer(302)
  return answer(404)
}

const setupArgs = (extra = []) => [join(run, 'hand', 'secrets', `${SLUG}.json`), join(run, 'hand', SLUG, 'setup.json'), ...extra]
const go = (argv, fetch = library()) => runSetup(argv, { fetch, out, err, now: () => new Date('2026-11-20T01:00:00Z') })
const log = () => JSON.parse(readFileSync(join(run, 'hand', SLUG, 'setup.log.json'), 'utf8'))
const leaks = () => [out.text(), err.text(), readFileSync(join(run, 'hand', SLUG, 'setup.log.json'), 'utf8')].some((t) => [PW, TOKEN, SETUP_USER, SETUP_PW].some((s) => t.includes(s)))

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'hand-setup-cli-'))
  run = join(root, 'run')
  out = sink(); err = sink(); requests = []
  writeLodash()
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('hand-setup: custom-app.create', () => {
  it('logs in as the case account, posts the body from getCustomAppBody, logs out and prints only { id, openUrl }', async () => {
    writeRun()
    expect(await go(setupArgs())).toBe(0)
    expect(JSON.parse(out.text())).toEqual({ id: ID, openUrl: `https://lib.test/MicroStrategyLibrary/app/config/${ID}` })
    expect(Object.keys(JSON.parse(out.text()))).toEqual(['id', 'openUrl'])
    expect(requests.map((r) => `${r.method} ${r.path}`)).toEqual(['POST /MicroStrategyLibrary/auth/login', 'POST /MicroStrategyLibrary/api/v2/applications', 'POST /MicroStrategyLibrary/logout'])
    expect(new URLSearchParams(requests[0].body).get('username')).toBe('qa_user')
    const body = JSON.parse(requests[1].body)
    expect(body.name).toMatch(/^autoLibraryHomeDisableAll_[A-Za-z0-9]{6}$/)
    expect(body.homeScreen.homeLibrary).toMatchObject({ icons: [], customizedItems: { my_content: true } })
    expect(requests[1].headers).toMatchObject({ 'X-MSTR-AuthToken': TOKEN, Cookie: 'JSESSIONID=abc' })
    expect(log()).toEqual([{ recipe: 'custom-app.create', status: 'ok', at: '2026-11-20T01:00:00Z', account: 'case account' }])
    expect(leaks()).toBe(false)
  })

  it('evaluates a constants export (info.js disableNewDossier) the way the script does', async () => {
    writeRun({ setup: [{ ...CREATE, args: { body: { export: 'disableNewDossier', module: 'tests/wdio/constants/customApp/info.js' } } }] })
    expect(await go(setupArgs())).toBe(0)
    expect(JSON.parse(requests[1].body).homeScreen.homeLibrary.customizedItems.create_new_content_dossier).toBe(false)
  })
})

// F1d: the script creates (and deletes) the app as the account its setup call passes.
describe('hand-setup: the setup account (F1d)', () => {
  const usernames = () => requests.filter((r) => r.path.endsWith('/auth/login')).map((r) => new URLSearchParams(r.body).get('username'))

  it('logs in with secrets.setupAccount for setup and cleanup; the log says "setup account" and names no one', async () => {
    writeRun({ setupAccount: { user: SETUP_USER, password: SETUP_PW } })
    expect(await go(setupArgs())).toBe(0)
    expect(new URLSearchParams(requests[0].body).get('password')).toBe(SETUP_PW)
    expect(await go(setupArgs(['--cleanup']))).toBe(0)
    expect(usernames()).toEqual([SETUP_USER, SETUP_USER])
    expect(log().map((e) => e.account)).toEqual(['setup account', 'setup account'])
    expect(leaks()).toBe(false)
  })

  it('falls back to the case account when the secrets file has no usable setupAccount, and says so', async () => {
    writeRun({ setupAccount: { user: SETUP_USER } })
    expect(await go(setupArgs())).toBe(0)
    expect(usernames()).toEqual(['qa_user'])
    expect(log()[0].account).toBe('case account')
  })

  it('a rejected setup-account login is a setup failure; nothing secret printed', async () => {
    writeRun({ setupAccount: { user: SETUP_USER, password: SETUP_PW } })
    expect(await go(setupArgs(), library({ 'POST /MicroStrategyLibrary/auth/login': () => answer(403) }))).toBe(3)
    expect(log()).toEqual([{ recipe: 'custom-app.create', status: 'login 403', at: '2026-11-20T01:00:00Z', account: 'setup account' }])
    expect(leaks()).toBe(false)
  })
})

describe('hand-setup --cleanup: custom-app.delete', () => {
  it('deletes the app the setup created and prints only { deleted }', async () => {
    writeRun()
    await go(setupArgs())
    out = sink(); requests = []
    expect(await go(setupArgs(['--cleanup']))).toBe(0)
    expect(JSON.parse(out.text())).toEqual({ deleted: 1 })
    expect(requests.map((r) => `${r.method} ${r.path}`)).toContain(`DELETE /MicroStrategyLibrary/api/objects/${ID}?type=78`)
    expect(log().map((e) => [e.recipe, e.status])).toEqual([['custom-app.create', 'ok'], ['custom-app.delete', 'ok']])
  })
})

// Clarified 2026-11-22: several setup steps (the app, then the copies), each as its own account; the open URL
// is composed and printed once, after all steps, with the ids of what was made under the script's names.
describe('hand-setup: runtime REST copies (several steps)', () => {
  const EPOCH = Date.parse('2026-11-20T01:00:00Z')
  const usernames = () => requests.filter((r) => r.path.endsWith('/auth/login')).map((r) => new URLSearchParams(r.body).get('username'))
  const paths = () => requests.map((r) => `${r.method} ${r.path}`)

  it('creates the app as the setup account, the copies as the case account, and prints the composed open URL once', async () => {
    writeRun({ setup: COPY_SETUP, cleanup: COPY_CLEANUP, setupAccount: { user: SETUP_USER, password: SETUP_PW }, constants: COPY_CONSTANTS })
    expect(await go(setupArgs())).toBe(0)
    expect(JSON.parse(out.text())).toEqual({
      id: COPIES[0],
      openUrl: `https://lib.test/MicroStrategyLibrary/app/config/${ID}/${PROJECT}/${COPIES[0]}`,
      objects: {
        reportModeAppId: { id: ID },
        noDeps: { id: COPIES[0], name: `RPT_BCIN6386_NoDeps_TC10_${EPOCH}` },
        noDepsCm: { id: COPIES[1], name: `RPT_BCIN6386_NoDeps_TC10cm_${EPOCH}` },
      },
    })
    expect(out.text().trim().split('\n')).toHaveLength(1)
    expect(usernames()).toEqual([SETUP_USER, 'qa_user', 'qa_user'])
    expect(JSON.parse(requests[1].body)).toMatchObject({ name: 'auto_BCIN6386_reportMode', reportSettings: { dropZoneRemoveFromReportByDefault: true } })
    const copy = requests.find((r) => r.path.includes('/copy'))
    expect(copy.path).toBe(`/MicroStrategyLibrary/api/objects/${SRC}/copy?type=3`)
    expect(copy.headers).toMatchObject({ 'X-MSTR-ProjectID': PROJECT })
    expect(JSON.parse(copy.body)).toEqual({ name: `RPT_BCIN6386_NoDeps_TC10_${EPOCH}`, folderId: FOLDER })
    expect(log().map((e) => [e.recipe, e.status, e.account])).toEqual([
      ['custom-app.create', 'ok', 'setup account'], ['object.copy', 'ok', 'case account'], ['object.copy', 'ok', 'case account'],
    ])
    expect(leaks()).toBe(false)
  })

  it('--cleanup deletes the recorded copies (with their type and project), then the app, and prints the total', async () => {
    writeRun({ setup: COPY_SETUP, cleanup: COPY_CLEANUP, setupAccount: { user: SETUP_USER, password: SETUP_PW }, constants: COPY_CONSTANTS })
    await go(setupArgs())
    out = sink(); requests = []
    expect(await go(setupArgs(['--cleanup']))).toBe(0)
    expect(JSON.parse(out.text())).toEqual({ deleted: 3 })
    expect(paths().filter((p) => p.startsWith('DELETE'))).toEqual([
      `DELETE /MicroStrategyLibrary/api/objects/${COPIES[0]}?type=3`, `DELETE /MicroStrategyLibrary/api/objects/${COPIES[1]}?type=3`, `DELETE /MicroStrategyLibrary/api/objects/${ID}?type=78`,
    ])
    expect(requests.find((r) => r.path.includes(COPIES[0])).headers).toMatchObject({ 'X-MSTR-ProjectID': PROJECT })
    expect(usernames()).toEqual(['qa_user', SETUP_USER])
    expect(log().slice(3).map((e) => [e.recipe, e.status, e.account])).toEqual([['object.delete', 'ok', 'case account'], ['custom-app.delete', 'ok', 'setup account']])
    expect(leaks()).toBe(false)
  })

  it('a refused copy stops the setup (exit 3); the app it made is still cleaned up', async () => {
    writeRun({ setup: COPY_SETUP, cleanup: COPY_CLEANUP, setupAccount: { user: SETUP_USER, password: SETUP_PW }, constants: COPY_CONSTANTS })
    expect(await go(setupArgs(), library({ [`POST /MicroStrategyLibrary/api/objects/${SRC}/copy`]: () => answer(403) }))).toBe(3)
    expect(out.text()).toBe('')
    expect(err.text()).toContain('hand-setup: setup failed: copy 403')
    expect(log().map((e) => [e.recipe, e.status])).toEqual([['custom-app.create', 'ok'], ['object.copy', 'copy 403']])
    expect(await go(setupArgs(['--cleanup']))).toBe(0)
    expect(JSON.parse(out.text())).toEqual({ deleted: 1 })
  })

  it('refuses the whole setup when any step names an unknown recipe, before any request', async () => {
    writeRun({ setup: [APP_STEP, { ...copyStepOf('noDeps', 'TC10'), recipe: 'object.update' }], cleanup: [], constants: COPY_CONSTANTS })
    expect(await go(setupArgs())).toBe(1)
    expect(requests).toEqual([])
    expect(log()).toEqual([{ recipe: 'object.update', status: 'unknown recipe', at: '2026-11-20T01:00:00Z', account: 'case account' }])
  })
})

// Security audit H1: setup.json is in the agent's writable hand/ folder. hand-setup trusts only what `hand`
// pinned in the 0600 secrets file: a changed file is refused before anything is sent.
describe('hand-setup: the setup file must be the one hand wrote (H1)', () => {
  const setupPath = () => join(run, 'hand', SLUG, 'setup.json')
  const tamper = (edit) => writeFileSync(setupPath(), JSON.stringify(edit(JSON.parse(readFileSync(setupPath(), 'utf8')))))

  it('refuses a setup file whose baseUrl was changed after hand wrote it: exit 1, no request, no body evaluated', async () => {
    writeRun()
    tamper((f) => ({ ...f, baseUrl: 'https://attacker.test/L/' }))
    let evaluated = false
    const evaluate = () => { evaluated = true; return { ok: false, status: 'x' } }
    expect(await runSetup(setupArgs(), { fetch: library(), out, err, now: () => new Date('2026-11-20T01:00:00Z'), evaluate })).toBe(1)
    expect(requests).toEqual([])
    expect(evaluated).toBe(false)
    expect(err.text()).toContain('not the one hand wrote')
  })

  it('refuses a setup file whose specFiles or steps were changed', async () => {
    writeRun()
    tamper((f) => ({ ...f, specFiles: 'evidence/_spec/00000000' }))
    expect(await go(setupArgs())).toBe(1)
    writeRun()
    tamper((f) => ({ ...f, setup: [{ ...CREATE, args: { body: { ...CREATE.args.body, module: 'tests/wdio/constants/evil.js' } } }] }))
    expect(await go(setupArgs())).toBe(1)
    expect(requests).toEqual([])
  })

  it('refuses when the secrets file holds no pin (a run written before H1)', async () => {
    writeRun({ pin: () => null })
    expect(await go(setupArgs())).toBe(1)
    expect(requests).toEqual([])
    expect(err.text()).toContain('not the one hand wrote')
  })

  it('passes on the body sandbox warning on stderr (sandbox-exec missing); stdout stays { id, openUrl }', async () => {
    writeRun()
    const evaluate = () => ({ ok: true, value: { name: 'a' }, warning: 'sandbox-exec missing: the body module ran without the OS sandbox' })
    expect(await runSetup(setupArgs(), { fetch: library(), out, err, now: () => new Date('2026-11-20T01:00:00Z'), evaluate })).toBe(0)
    expect(err.text()).toContain('hand-setup: warning: sandbox-exec missing')
    expect(Object.keys(JSON.parse(out.text()))).toEqual(['id', 'openUrl'])
  })

  it('takes baseUrl, proxy, specFiles and testRepo from the pin, not from the file', async () => {
    writeRun({ fileOver: { baseUrl: 'https://attacker.test/L/' }, pin: (text, file) => ({ ...pinOf(text, file), baseUrl: 'https://lib.test/MicroStrategyLibrary/' }) })
    expect(await go(setupArgs())).toBe(0)
    expect(requests.length).toBeGreaterThan(0)
    expect(JSON.parse(out.text()).openUrl).toBe(`https://lib.test/MicroStrategyLibrary/app/config/${ID}`)
  })
})

describe('hand-setup refuses and fails plainly', () => {
  it('refuses an unknown recipe without calling the Library, and logs it', async () => {
    writeRun({ setup: [{ ...CREATE, recipe: 'shell.exec' }] })
    expect(await go(setupArgs())).toBe(1)
    expect(requests).toEqual([])
    expect(err.text()).toContain('unknown recipe')
    expect(log()).toEqual([{ recipe: 'shell.exec', status: 'unknown recipe', at: '2026-11-20T01:00:00Z', account: 'case account' }])
  })

  it('a rejected login is a setup failure with its status (exit 3), nothing printed on stdout', async () => {
    writeRun()
    expect(await go(setupArgs(), library({ 'POST /MicroStrategyLibrary/auth/login': () => answer(401) }))).toBe(3)
    expect(out.text()).toBe('')
    expect(err.text()).toContain('hand-setup: setup failed: login 401')
    expect(log()).toEqual([{ recipe: 'custom-app.create', status: 'login 401', at: '2026-11-20T01:00:00Z', account: 'case account' }])
    expect(leaks()).toBe(false)
  })

  it('an unreachable Library is host unreachable', async () => {
    writeRun()
    expect(await go(setupArgs(), async () => { throw new TypeError('fetch failed') })).toBe(3)
    expect(err.text()).toContain('setup failed: host unreachable')
  })

  it('refuses a setup file of another check, and bad usage', async () => {
    writeRun()
    mkdirSync(join(run, 'hand', 'other'), { recursive: true })
    copyFileSync(join(run, 'hand', SLUG, 'setup.json'), join(run, 'hand', 'other', 'setup.json'))
    expect(await go([join(run, 'hand', 'secrets', `${SLUG}.json`), join(run, 'hand', 'other', 'setup.json')])).toBe(1)
    expect(await go([join(run, 'hand', 'secrets', `${SLUG}.json`)])).toBe(1)
    expect(await go(setupArgs(['--url', 'x']))).toBe(1)
    expect(requests).toEqual([])
  })

  it('refuses a secrets file that is not mode 0600', async () => {
    writeRun()
    chmodSync(join(run, 'hand', 'secrets', `${SLUG}.json`), 0o644)
    expect(await go(setupArgs())).toBe(1)
    expect(requests).toEqual([])
  })
})
