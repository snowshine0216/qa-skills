// `run.sh file` and the test login (SPEC-duplicates-and-login L1) end to end over a temp data root, with the fake jira /
// curl first on PATH (file/fakeJira.mjs; the real jira-cli wrappers run, Jira is never reached): the create payload has
// the line under Environment, the linked comment has none, and no file `file` writes (or its JSON line) holds the password.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { approveCommand } from '../../lib/cli/approve.mjs'
import { reRenderInPlace } from '../../lib/runstate/inPlaceRender.mjs'
import { fileCommand } from '../../lib/cli/file.mjs'
import { handCommand, handResumeCli } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { loadProfile, PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { fakeCalls, fakeJira } from '../file/fakeJira.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const RUN = 'reporteditor:2026-11-18'
const PROD = `${RUN}:wdio-jenkins:Menubar:TC85654`
const PROD_SLUG = slug(PROD)
const PASSWORD = 'Pw-L1-SENTINEL-*4242*'
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b30000000049454e44ae426082', 'hex')
const TICKET = {
  summary: 'Report Editor: the File menu has no Close item', description: 'The File menu of the report editor lists no Close item.',
  steps: '1. Open the report as the test user\n2. Click File', expected: 'Close is listed', actual: 'Close is missing',
  environment: 'Library web, Chrome', comment: 'The 2026-11-19 hand check saw it again.',
}
const CREATE_URL = 'https://example.atlassian.net/rest/api/3/issue'

let root
let dir
let fake
let profilesDir
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const caseFile = () => join(dir, 'cases', `${PROD_SLUG}.json`)
const baseDeps = () => ({
  ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: () => new Date('2026-11-19T06:00:00Z'),
  stampIo: { stamp: async () => ({ ok: true }), hasSessionStamp: () => false },
})
const file = (behaviour) => {
  const base = baseDeps()
  return fileCommand(['--run', dir, '--case', PROD], { ...base, profilesDir, env: { ...base.env, ...fakeJira(fake, behaviour) }, now: () => new Date('2026-11-19T07:00:00Z') })
}
const adfText = (node) => (node.text ?? '') + (node.content ?? []).map(adfText).join(node.type === 'doc' ? '\n' : '')
const createCall = () => fakeCalls(fake).find((c) => c.argv[0] === 'curl' && c.argv.includes(CREATE_URL))
const commentCall = () => fakeCalls(fake).find((c) => c.argv.slice(0, 2).join(' ') === 'issue comment')

// The report page shows the test login by design (SPEC-report-render "Login row", the {{login}} token): report.html is
// checked by itself (reportPasswords), versions/ holds byte copies of the earlier report.html `file` replaced, and the
// publish folder byte copies of report.html (the publish copy `file` refreshes, #1266, and its .prior.html).
const isPage = (path) => path === join(dir, 'report.html') || path.startsWith(join(dir, 'versions')) || path.startsWith(join(root, 'publish'))
// Every file under the temp data root but the fake Jira's own call log (the Jira side of the boundary) and the page.
const filesUnder = (at) => readdirSync(at, { withFileTypes: true }).flatMap((e) => {
  const path = join(at, e.name)
  if (path === fake || isPage(path)) return []
  return e.isDirectory() ? filesUnder(path) : [path]
})
const holdingPassword = () => filesUnder(root).filter((p) => readFileSync(p, 'utf8').includes(PASSWORD)).map((p) => relative(root, p)).sort()
// report.html: how often the password shows; it never holds the ticket's "Login: <user> / <password>" line.
const reportPasswords = () => {
  const html = readFileSync(join(dir, 'report.html'), 'utf8')
  expect(html).not.toContain(`Login: qa_tester / ${PASSWORD}`)
  return html.split(PASSWORD).length - 1
}
// The page re-rendered with the account just set, as `file` will re-render it (so before and after compare alike).
const rerender = async () => {
  const run = readJson(join(dir, 'run.json'))
  const { profile } = await loadProfile('reporteditor', profilesDir)
  expect(await reRenderInPlace({ ...baseDeps(), runDir: dir, run, profile, clock: baseDeps().now, dataRoot: root }, run, false)).not.toHaveProperty('error')
}

const writeProfile = () => {
  profilesDir = join(root, 'profiles')
  mkdirSync(profilesDir, { recursive: true })
  const profile = readJson(join(PROFILES_DIR, 'reporteditor.json'))
  const jira = { project: 'BCIN', issueType: 'Bug', labels: ['areview'], components: ['Report Editor'], priority: 'High' }
  writeFileSync(join(profilesDir, 'reporteditor.json'), JSON.stringify({ ...profile, handoff: { ...profile.handoff, jira } }))
}

const failProduct = () => {
  const at = join(dir, 'hand', PROD_SLUG)
  mkdirSync(at, { recursive: true })
  for (const n of [1, 2, 3]) {
    writeFileSync(join(at, `attempt-${n}.png`), PNG)
    writeFileSync(join(at, `attempt-${n}.json`), JSON.stringify({ n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome: 'not-expected', steps: [{ action: 'open the report', url: null, observation: 'Close missing' }] }))
  }
  writeFileSync(join(at, 'REPRO.md'), '1. Open the report\n2. Click File\nExpect: Close is listed\nActual: Close is missing\n')
  const attempts = [1, 2, 3].map((n) => ({ n, outcome: 'not-expected', observation: 'Close missing', screenshot: join(at, `attempt-${n}.png`) }))
  writeFileSync(join(dir, 'hand', `${PROD_SLUG}.json`), JSON.stringify({
    caseId: PROD, verdict: 'FAIL PRODUCT', class: 'PRODUCT', attempts,
    actionsPerformed: [{ step: 2, action: "reportMenubar.clickMenuItem('File')", target: 'File menu' }],
    notes: 'Close is missing every time.', when: '2026-11-19', jira: null,
  }))
}

// The case's own login (the spec's constant): set on the case file, the run's one copy of it.
const setAccount = (account) => {
  const kase = readJson(caseFile())
  writeFileSync(caseFile(), JSON.stringify({ ...kase, account: { ...kase.account, ...account } }))
}
const USER = { value: 'qa_tester', source: 'spec:L4' }

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-file-login-')))
  fake = join(root, 'fake')
  writeProfile()
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
  expect((await handCommand(['--run', dir], baseDeps())).state).toBe('awaiting-hand')
  failProduct()
  expect(await handResumeCli(['--run', dir], baseDeps())).toMatchObject({ exitCode: 0, state: 're-rendered' })
  expect(await approveCommand(['--run', dir, '--case', PROD, '--for', 'jira', '--note', 'file it'], { ...baseDeps(), profilesDir })).toMatchObject({ exitCode: 0 })
  mkdirSync(join(dir, 'handoff', 'jira'), { recursive: true })
  writeFileSync(join(dir, 'handoff', 'jira', `${PROD_SLUG}.ticket.json`), JSON.stringify(TICKET))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('a create: the login under Environment in the Jira payload, nowhere else', () => {
  it('the payload has the line; the JSON line, result, pending marker, outcome and report never hold the password', async () => {
    setAccount({ user: USER, password: { value: PASSWORD, source: 'spec:L5', secret: true } })
    await rerender()
    const before = holdingPassword()
    expect(before).toEqual([relative(root, caseFile())])
    const shown = reportPasswords()
    expect(shown).toBeGreaterThan(0)
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(out).toMatchObject({ exitCode: 0, status: 'filed', jira: 'BCIN-777', mode: 'filed' })
    const description = adfText(JSON.parse(createCall().body).fields.description)
    expect(description).toContain(`Library web, Chrome\nLogin: qa_tester / ${PASSWORD}\nEvidence`)
    expect(JSON.stringify(out)).not.toContain(PASSWORD)
    for (const rel of ['result.json', 'attempt.json']) expect(readFileSync(join(dir, 'handoff', 'jira', `${PROD_SLUG}.${rel}`), 'utf8')).not.toContain(PASSWORD)
    expect(holdingPassword()).toEqual(before)
    expect(reportPasswords()).toBe(shown)
  })

  it('an empty password: "(no password)"', async () => {
    setAccount({ user: USER, password: { value: '', source: 'spec:L5', secret: true } })
    await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(adfText(JSON.parse(createCall().body).fields.description)).toContain('Library web, Chrome\nLogin: qa_tester (no password)\nEvidence')
  })

  it('an unknown password: "(password not known)"', async () => {
    setAccount({ user: USER, password: { unresolved: 'need consts.pw' } })
    await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(adfText(JSON.parse(createCall().body).fields.description)).toContain('Library web, Chrome\nLogin: qa_tester (password not known)\nEvidence')
  })

  it('an unresolved user: no login line', async () => {
    setAccount({ user: { unresolved: 'need consts.user' }, password: { value: PASSWORD, source: 'spec:L5', secret: true } })
    await file({ FAKE_JIRA_SEARCH: 'miss' })
    const description = adfText(JSON.parse(createCall().body).fields.description)
    expect(description).toContain('Library web, Chrome\nEvidence')
    expect(description).not.toContain('Login:')
  })
})

describe('linked: the evidence comment has no login', () => {
  it('one comment without the line or the password; no file holds the password', async () => {
    setAccount({ user: USER, password: { value: PASSWORD, source: 'spec:L5', secret: true } })
    await rerender()
    const before = holdingPassword()
    const shown = reportPasswords()
    const out = await file({ FAKE_JIRA_SEARCH: 'hit' })
    expect(out).toMatchObject({ exitCode: 0, status: 'linked', jira: 'BCIN-99' })
    expect(commentCall().body).not.toContain('Login:')
    expect(commentCall().body).not.toContain(PASSWORD)
    expect(createCall()).toBeUndefined()
    expect(JSON.stringify(out)).not.toContain(PASSWORD)
    expect(holdingPassword()).toEqual(before)
    expect(reportPasswords()).toBe(shown)
  })
})
