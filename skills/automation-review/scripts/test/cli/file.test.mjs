// `run.sh file --run <dir> --case <id>` (SPEC-actions F4) end to end on a pipeline run whose hand check
// found FAIL PRODUCT and whose ticket the owner approved, with a fake jira / curl first on PATH (the real
// jira-cli wrappers run; Jira is never reached).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug, validateOutcome } from '../../../../../lib/qa-review/index.mjs'
import { readTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { approveCommand } from '../../lib/cli/approve.mjs'
import { fileCommand } from '../../lib/cli/file.mjs'
import { parseFileArgs } from '../../lib/cli/fileArgs.mjs'
import { handCommand, handResumeCli } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { outcomesPath } from '../../lib/outcomes/events.mjs'
import { FILE_SKILL, createStampIo } from '../../lib/io/stampIo.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { FAKE_TOKEN, fakeCalls, fakeJira } from '../file/fakeJira.mjs'
import { packWithPriors, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const RUN = 'reporteditor:2026-11-18'
const PROD = `${RUN}:wdio-jenkins:Menubar:TC85654`
const PROD_SLUG = slug(PROD)
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b30000000049454e44ae426082', 'hex')

let root
let dir
let fake
let profilesDir
const readText = (path) => readFileSync(path, 'utf8')
const readJson = (path) => JSON.parse(readText(path))
const baseDeps = () => ({
  ...pipelineDeps(root), packPath: join(root, 'pack.json'), now: () => new Date('2026-11-19T06:00:00Z'),
  stampIo: { stamp: async () => ({ ok: true }), hasSessionStamp: () => false },
})
const deps = (behaviour = {}, over = {}) => {
  const base = baseDeps()
  return { ...base, profilesDir, env: { ...base.env, ...fakeJira(fake, behaviour) }, now: () => new Date('2026-11-19T07:00:00Z'), ...over }
}
const file = (behaviour, over) => fileCommand(['--run', dir, '--case', PROD], deps(behaviour, over))
const outcomes = () => (existsSync(outcomesPath(root)) ? readText(outcomesPath(root)).trim().split('\n').map((l) => JSON.parse(l)) : [])
const linked = () => outcomes().filter((o) => o.event === 'jira-linked')
const resultFile = () => join(dir, 'handoff', 'jira', `${PROD_SLUG}.result.json`)
const ticketFile = () => join(dir, 'handoff', 'jira', `${PROD_SLUG}.ticket.json`)
const rowOf = (tc) => readText(join(dir, 'report.html')).split('\n').find((l) => l.startsWith('<tr>') && l.includes(`<td>${tc}</td>`))
const CREATE_URL = 'https://example.atlassian.net/rest/api/3/issue'
const verbOf = (c) => {
  if (c.argv[0] !== 'curl') return c.argv.slice(0, 2).join(' ')
  return c.argv.includes(CREATE_URL) ? 'rest create' : 'curl'
}
const jiraVerbs = () => fakeCalls(fake).map(verbOf)
const createCall = () => fakeCalls(fake).find((c) => verbOf(c) === 'rest create')
const adfText = (node) => (node.text ?? '') + (node.content ?? []).map(adfText).join(node.type === 'doc' ? '\n' : '')

const writeProfile = (jira) => {
  profilesDir = join(root, 'profiles')
  mkdirSync(profilesDir, { recursive: true })
  const profile = readJson(join(PROFILES_DIR, 'reporteditor.json'))
  const { jira: committed, ...handoff } = profile.handoff
  writeFileSync(join(profilesDir, 'reporteditor.json'), JSON.stringify({ ...profile, handoff: { ...handoff, ...(jira ? { jira } : {}) } }))
}

const TICKET = {
  summary: 'Report Editor: the File menu has no Close item', description: 'The File menu of the report editor lists no Close item.',
  steps: '1. Open the report as the test user\n2. Click File', expected: 'Close is listed', actual: 'Close is missing',
  environment: 'Library web, Chrome', comment: 'The 2026-11-19 hand check saw it again.',
}
const writeTicket = (over = {}) => {
  mkdirSync(join(dir, 'handoff', 'jira'), { recursive: true })
  writeFileSync(ticketFile(), JSON.stringify({ ...TICKET, ...over }))
}

const failProduct = () => {
  const at = join(dir, 'hand', PROD_SLUG)
  mkdirSync(at, { recursive: true })
  for (const n of [1]) {
    writeFileSync(join(at, `attempt-${n}.png`), PNG)
    writeFileSync(join(at, `attempt-${n}.json`), JSON.stringify({ n, startedAt: '2026-11-19T06:00:00Z', endedAt: '2026-11-19T06:01:00Z', outcome: 'not-expected', steps: [{ action: 'open the report', url: null, observation: 'Close missing' }] }))
  }
  writeFileSync(join(at, 'REPRO.md'), '1. Open the report\n2. Click File\nExpect: Close is listed\nActual: Close is missing\n')
  const attempts = [1].map((n) => ({ n, outcome: 'not-expected', observation: 'Close missing', screenshot: join(at, `attempt-${n}.png`) }))
  writeFileSync(join(dir, 'hand', `${PROD_SLUG}.json`), JSON.stringify({
    caseId: PROD, verdict: 'FAIL PRODUCT', class: 'PRODUCT', attempts,
    actionsPerformed: [{ step: 2, action: "reportMenubar.clickMenuItem('File')", target: 'File menu' }],
    notes: 'Close is missing every time.', when: '2026-11-19', jira: null,
  }))
}

const approveJira = () => approveCommand(['--run', dir, '--case', PROD, '--for', 'jira', '--note', 'file it'], { ...baseDeps(), profilesDir })

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-file-')))
  fake = join(root, 'fake')
  writeProfile({ project: 'BCIN', issueType: 'Bug', labels: ['areview'], components: ['Report Editor'], priority: 'High' })
  const out = await runCommand(['--profile', 'reporteditor'], { ...pipelineDeps(root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: packWithPriors(root) })
  expect(out.state).toBe('handed-off')
  dir = runDirOf(root)
  expect((await handCommand(['--run', dir], baseDeps())).state).toBe('awaiting-hand')
  failProduct()
  expect(await handResumeCli(['--run', dir], baseDeps())).toMatchObject({ exitCode: 0, state: 're-rendered' })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('approved, no open ticket for the TC → create + attach → filed', () => {
  beforeEach(async () => {
    expect(await approveJira()).toMatchObject({ exitCode: 0 })
    writeTicket()
  })

  it('creates the issue with the profile fields (ai-discovered added), attaches the screenshots, records jira-linked filed', async () => {
    const run = readText(join(dir, 'run.json'))
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(out).toMatchObject({ exitCode: 0, command: 'file', status: 'filed', jira: 'BCIN-777', mode: 'filed', commented: false, state: 're-rendered' })
    expect(jiraVerbs()).toEqual(['issue list', 'rest create', 'curl'])
    const [search, create, attach] = fakeCalls(fake)
    expect(search.argv).toEqual(expect.arrayContaining(['--project', 'BCIN']))
    expect(search.argv.join(' ')).toContain('TC85654')
    const { fields } = JSON.parse(create.body)
    expect(fields).toMatchObject({
      project: { key: 'BCIN' }, issuetype: { name: 'Bug' }, summary: TICKET.summary, priority: { name: 'High' },
      components: [{ name: 'Report Editor' }], labels: ['areview', 'ai-discovered'],
    })
    expect(fields.description.content.find((n) => n.type === 'heading' && adfText(n) === 'Steps to reproduce')).toBeDefined()
    expect(adfText(fields.description)).toContain('Open the report as the test user')
    expect(adfText(fields.description)).toContain('Test case: TC85654 (Menubar)')
    expect(adfText(fields.description)).toContain(`hand/${PROD_SLUG}/REPRO.md`)
    expect(create.argv.join('\n')).not.toContain(FAKE_TOKEN)
    expect(attach.argv).toContain('https://example.atlassian.net/rest/api/3/issue/BCIN-777/attachments')
    expect(attach.argv.filter((a) => a.startsWith('file=@'))).toHaveLength(1)
    expect(attach.argv.join('\n')).not.toContain(FAKE_TOKEN)
    const [event] = linked()
    expect(validateOutcome(event)).toEqual({ ok: true, errors: [] })
    expect(event).toMatchObject({
      caseKey: 'wdio-jenkins:Menubar:TC85654', settles: PROD,
      value: { jira: 'BCIN-777', mode: 'filed', commented: false, evidence: [`hand/${PROD_SLUG}/REPRO.md`, `hand/${PROD_SLUG}/attempt-1.png`] },
      source: { kind: 'areview-file' },
    })
    expect(readJson(resultFile())).toEqual({ status: 'filed', jira: 'BCIN-777', at: '2026-11-19T07:00:00Z' })
    expect(rowOf('TC85654')).toContain('BCIN-777')
    expect(readText(join(dir, 'run.json'))).toBe(run)
    expect(readJson(join(dir, 'review-summary.json')).cases.find((c) => c.caseId === PROD).actions.ticket).toMatchObject({ state: 'filed', ref: 'BCIN-777' })
  })

  it('returns the re-rendered canonical report', async () => {
    const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(out).toMatchObject({ exitCode: 0, status: 'filed', publish: { path: join(dir, 'report.html'), sha256: sha(join(dir, 'report.html')), action: 'canonical' } })
  })

  it('ignores the legacy publish override while keeping the ticket result and outcome', async () => {
    const blocker = join(root, 'not-a-folder')
    writeFileSync(blocker, 'x')
    const d = deps({ FAKE_JIRA_SEARCH: 'miss' })
    const out = await fileCommand(['--run', dir, '--case', PROD], { ...d, env: { ...d.env, AUTOMATION_REVIEW_PUBLISH_DIR: blocker } })
    expect(out).toMatchObject({ exitCode: 0, status: 'filed', publish: { action: 'canonical', path: join(dir, 'report.html') } })
    expect(readJson(resultFile())).toMatchObject({ status: 'filed' })
    expect(linked()).toHaveLength(1)
  })

  // Reviewer #5: the ticket exists once Jira said so; a failed outcome append must not make the case ready again.
  it('the outcome cannot be appended: the result still says filed with the key, the case is settled (never filed twice)', async () => {
    writeFileSync(outcomesPath(root), '')
    chmodSync(outcomesPath(root), 0o444)
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    chmodSync(outcomesPath(root), 0o644)
    expect(out).toMatchObject({ exitCode: 1, error: 'OUTCOME_NOT_RECORDED', status: 'filed', jira: 'BCIN-777' })
    expect(readJson(resultFile())).toMatchObject({ status: 'filed', jira: 'BCIN-777', reason: expect.stringMatching(/^outcome not recorded/) })
    expect(readText(outcomesPath(root))).toBe('')
    expect(await file({ FAKE_JIRA_SEARCH: 'miss' })).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED', actionState: 'filed' })
    expect(jiraVerbs().filter((v) => v === 'rest create')).toHaveLength(1)
  })

  it('a create failure: result failed with the reason, no outcome, exit 2; the report shows ticket: failed', async () => {
    const out = await file({ FAKE_JIRA_SEARCH: 'miss', FAKE_JIRA_CREATE: 'fail' })
    expect(out).toMatchObject({ exitCode: 2, error: 'JIRA_FAILED', status: 'failed' })
    expect(readJson(resultFile())).toMatchObject({ status: 'failed', reason: expect.stringContaining('priority is invalid'), at: '2026-11-19T07:00:00Z' })
    expect(linked()).toEqual([])
    expect(rowOf('TC85654')).toContain('ticket: failed')
  })

  it('a search failure stops before any write', async () => {
    const out = await file({ FAKE_JIRA_SEARCH: 'fail' })
    expect(out).toMatchObject({ exitCode: 2, error: 'JIRA_FAILED' })
    expect(jiraVerbs()).toEqual(['issue list'])
    expect(linked()).toEqual([])
  })

  it('failed screenshots after the create keep the filing (the ticket exists) and say so in the result', async () => {
    const out = await file({ FAKE_JIRA_SEARCH: 'miss', FAKE_CURL: 'fail' })
    expect(out).toMatchObject({ exitCode: 0, status: 'filed', jira: 'BCIN-777' })
    expect(readJson(resultFile())).toMatchObject({ status: 'filed', reason: expect.stringContaining('screenshots not attached') })
    expect(linked()).toHaveLength(1)
  })
})

// Security audit C: only real PNGs inside the case's hand/<slug>/ folder are attached.
describe('attachments: real PNGs inside the derived hand folder only', () => {
  it('attack: a non-PNG attempt file and a symlink out of the folder are not attached', async () => {
    expect(await approveJira()).toMatchObject({ exitCode: 0 })
    writeTicket()
    writeFileSync(join(dir, 'hand', PROD_SLUG, 'attempt-2.png'), 'not a png')
    symlinkSync(join(root, 'secret.png'), join(dir, 'hand', PROD_SLUG, 'attempt-3.png'))
    writeFileSync(join(root, 'secret.png'), PNG)
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(out).toMatchObject({ exitCode: 0, status: 'filed' })
    const attach = fakeCalls(fake).find((c) => verbOf(c) === 'curl')
    const files = attach.argv.filter((a) => a.startsWith('file=@'))
    expect(files).toHaveLength(1)
    expect(files[0]).toContain(join(dir, 'hand', PROD_SLUG, 'attempt-1.png'))
  })
})

describe('approved, an open ticket names the TC → one comment → linked', () => {
  beforeEach(async () => {
    expect(await approveJira()).toMatchObject({ exitCode: 0 })
    writeTicket()
  })

  it('comments once on the oldest hit with the new evidence, attaches, never creates, records linked-existing commented', async () => {
    const out = await file({ FAKE_JIRA_SEARCH: 'hit' })
    expect(out).toMatchObject({ exitCode: 0, status: 'linked', jira: 'BCIN-99', mode: 'linked-existing', commented: true })
    expect(jiraVerbs()).toEqual(['issue list', 'issue comment', 'curl'])
    const comment = fakeCalls(fake)[1]
    expect(comment.argv.slice(0, 4)).toEqual(['issue', 'comment', 'add', 'BCIN-99'])
    expect(comment.body).toContain(TICKET.comment)
    expect(comment.body).toContain('automation-review 2026-11-18')
    expect(comment.body).toContain('Repro: Actual: Close is missing')
    expect(comment.body).toContain('Screenshots: attempt-1.png')
    expect(linked().map((o) => o.value)).toEqual([expect.objectContaining({ jira: 'BCIN-99', mode: 'linked-existing', commented: true })])
    expect(readJson(resultFile())).toEqual({ status: 'linked', jira: 'BCIN-99', at: '2026-11-19T07:00:00Z' })
    expect(rowOf('TC85654')).toContain('BCIN-99')
  })

  it('a second file for the same case is refused: no second comment', async () => {
    expect((await file({ FAKE_JIRA_SEARCH: 'hit' })).exitCode).toBe(0)
    const before = fakeCalls(fake).length
    expect(await file({ FAKE_JIRA_SEARCH: 'hit' })).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED', actionState: 'linked' })
    expect(fakeCalls(fake)).toHaveLength(before)
    expect(linked()).toHaveLength(1)
  })

  it('a comment failure: failed, nothing recorded', async () => {
    expect(await file({ FAKE_JIRA_SEARCH: 'hit', FAKE_JIRA_COMMENT: 'fail' })).toMatchObject({ exitCode: 2, error: 'JIRA_FAILED' })
    expect(linked()).toEqual([])
    expect(readJson(resultFile()).status).toBe('failed')
  })
})

// Security L10: a crash after the Jira write but before the result file must not comment (or create) twice.
describe('a crash after the Jira write leaves a pending marker; the retry stops for the owner', () => {
  const markerFile = () => join(dir, 'handoff', 'jira', `${PROD_SLUG}.attempt.json`)
  beforeEach(async () => {
    expect(await approveJira()).toMatchObject({ exitCode: 0 })
    writeTicket()
  })

  it('the marker is written before the comment: { at, approval, action, key }, older than the result', async () => {
    expect(await file({ FAKE_JIRA_SEARCH: 'hit' })).toMatchObject({ exitCode: 0, status: 'linked' })
    expect(readJson(markerFile())).toEqual({ at: '2026-11-19T07:00:00Z', approval: '2026-11-19T06:00:00Z', action: 'comment', key: 'BCIN-99' })
  })

  it('a marker without a newer result: UNSETTLED_ATTEMPT, no Jira call, a failed result naming the ticket; approving again files', async () => {
    writeFileSync(markerFile(), JSON.stringify({ at: '2026-11-19T06:30:00Z', approval: '2026-11-19T06:00:00Z', action: 'comment', key: 'BCIN-99' }))
    const out = await file({ FAKE_JIRA_SEARCH: 'hit' })
    expect(out).toMatchObject({ exitCode: 1, error: 'UNSETTLED_ATTEMPT', status: 'failed' })
    expect(fakeCalls(fake)).toEqual([])
    expect(readJson(resultFile())).toMatchObject({ status: 'failed', reason: expect.stringMatching(/BCIN-99.*approve again/) })
    expect(linked()).toEqual([])
    const later = { ...baseDeps(), profilesDir, now: () => new Date('2026-11-19T08:00:00Z') }
    expect(await approveCommand(['--run', dir, '--case', PROD, '--for', 'jira', '--note', 'checked BCIN-99: no comment, file again'], later)).toMatchObject({ exitCode: 0 })
    expect(await file({ FAKE_JIRA_SEARCH: 'hit' }, { now: () => new Date('2026-11-19T09:00:00Z') })).toMatchObject({ exitCode: 0, status: 'linked', jira: 'BCIN-99' })
    expect(jiraVerbs()).toEqual(['issue list', 'issue comment', 'curl'])
  })

  it('a create crash is caught the same way (no second ticket)', async () => {
    writeFileSync(markerFile(), JSON.stringify({ at: '2026-11-19T06:30:00Z', approval: '2026-11-19T06:00:00Z', action: 'create' }))
    expect(await file({ FAKE_JIRA_SEARCH: 'miss' })).toMatchObject({ exitCode: 1, error: 'UNSETTLED_ATTEMPT' })
    expect(fakeCalls(fake)).toEqual([])
    expect(readJson(resultFile()).reason).toMatch(/may have created a ticket in BCIN/)
  })

  it('a marker settled by a newer result does not stop the next approved attempt', async () => {
    expect(await file({ FAKE_JIRA_SEARCH: 'hit', FAKE_JIRA_COMMENT: 'fail' })).toMatchObject({ exitCode: 2, error: 'JIRA_FAILED' })
    const later = { ...baseDeps(), profilesDir, now: () => new Date('2026-11-19T08:00:00Z') }
    expect((await approveCommand(['--run', dir, '--case', PROD, '--for', 'jira', '--note', 'retry'], later)).exitCode).toBe(0)
    expect(await file({ FAKE_JIRA_SEARCH: 'hit' }, { now: () => new Date('2026-11-19T09:00:00Z') })).toMatchObject({ exitCode: 0, status: 'linked' })
  })
})

describe('the ticket text is checked before Jira is touched', () => {
  beforeEach(async () => { expect(await approveJira()).toMatchObject({ exitCode: 0 }) })

  it.each([
    ['a placeholder', { steps: '1. Open <open URL>' }, 'steps: contains a template placeholder'],
    ['a password', { environment: 'password: hunter22' }, 'environment: writes a password'],
    ['an empty field', { expected: '' }, 'expected: must be non-empty text'],
  ])('%s → FILE_FAILED, result failed, no Jira call', async (_, over, error) => {
    writeTicket(over)
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(out).toMatchObject({ exitCode: 1, error: 'FILE_FAILED', status: 'failed', errors: [error] })
    expect(fakeCalls(fake)).toEqual([])
    expect(readJson(resultFile())).toMatchObject({ status: 'failed', reason: expect.stringContaining(error) })
  })

  const caseSecret = () => {
    const casePath = join(dir, 'cases', `${PROD_SLUG}.json`)
    const kase = readJson(casePath)
    writeFileSync(casePath, JSON.stringify({ ...kase, account: { ...kase.account, password: { value: 'Case-Pw-7781', source: 'console:L5', secret: true } } }))
    return 'Case-Pw-7781'
  }
  const handSecret = () => {
    mkdirSync(join(dir, 'hand', 'secrets'), { recursive: true })
    writeFileSync(join(dir, 'hand', 'secrets', `${PROD_SLUG}.json`), JSON.stringify({ caseId: PROD, user: 'qa', password: 'Hand-Pw-5512' }))
    return 'Hand-Pw-5512'
  }

  it.each([['the case file', caseSecret], ['a reachable hand secrets file', handSecret]])('a password of %s is refused, and not echoed', async (_, plant) => {
    const password = plant()
    writeTicket({ description: `Logged in with ${password} and opened the report.` })
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(out).toMatchObject({ exitCode: 1, error: 'FILE_FAILED', errors: ['description: holds a secret value'] })
    expect(JSON.stringify(out)).not.toContain(password)
    expect(readText(resultFile())).not.toContain(password)
    expect(fakeCalls(fake)).toEqual([])
  })

  // Security audit C: a credential never leaves in a ticket or a comment.
  it.each([
    ['a token shape', { description: 'Logged in with ATATT3xFfGF0abcdefghijklmnopqrstuvwxyz0123 and opened it.' }, {}, 'description: holds an Atlassian API token', 'ATATT3xFfGF0'],
    ['a token variable\'s value', { comment: 'token jira-env-token-31415 seen' }, { JIRA_API_TOKEN: 'jira-env-token-31415' }, 'comment: holds a secret value', 'jira-env-token-31415'],
    ['a password variable\'s value (L8)', { comment: 'typed mstr-env-pass-2718 again' }, { MSTR_PASSWORD: 'mstr-env-pass-2718' }, 'comment: holds a secret value', 'mstr-env-pass-2718'],
    ['a link to another host (M5)', { description: 'Details: https://evil.example.net/steal' }, {}, 'description: links outside the allowed hosts', 'evil.example.net'],
    ['a Jira mention (M5)', { comment: 'cc [~accountid:5b10a2844c20165700ede21g]' }, {}, 'comment: mentions a Jira account', '5b10a2844c'],
  ])('attack: %s in the ticket is refused, named, never echoed', async (_, over, env, error, secret) => {
    writeTicket(over)
    const out = await file({ FAKE_JIRA_SEARCH: 'miss', ...env })
    expect(out).toMatchObject({ exitCode: 1, error: 'FILE_FAILED', errors: [error] })
    expect(JSON.stringify(out)).not.toContain(secret)
    expect(fakeCalls(fake)).toEqual([])
  })

  it('no ticket file → FILE_FAILED (the agent writes it first)', async () => {
    expect(await file({})).toMatchObject({ exitCode: 1, error: 'FILE_FAILED', status: 'failed' })
    expect(readJson(resultFile()).reason).toContain('.ticket.json')
  })
})

// Owner decision 2026-11-21: BCIN Defects require Regression, Release and Build Number. jira-cli 1.7 cannot send the
// version-typed Release, so the create is a REST call with the fields by id (the operator's jira-cli config maps them).
describe('handoff.jira custom fields and the build number field', () => {
  const markerFile = () => join(dir, 'handoff', 'jira', `${PROD_SLUG}.attempt.json`)
  const setLibraryVersion = (libraryVersion) => {
    const casePath = join(dir, 'cases', `${PROD_SLUG}.json`)
    const kase = readJson(casePath)
    writeFileSync(casePath, JSON.stringify({ ...kase, server: { ...kase.server, libraryVersion } }))
  }
  beforeEach(async () => {
    writeProfile({ project: 'BCIN', issueType: 'Defect', labels: ['ai-discovered'], priority: 'Low', custom: { regression: 'Yes', release: '26.12' }, buildNumber: 'build-number' })
    expect(await approveJira()).toMatchObject({ exitCode: 0 })
    writeTicket()
  })

  it('creates with each profile entry by field id per its datatype and the case Library build as the build number', async () => {
    setLibraryVersion({ value: '11.6.1200.01647', source: 'console:L12' })
    expect(await file({ FAKE_JIRA_SEARCH: 'miss' })).toMatchObject({ exitCode: 0, status: 'filed', jira: 'BCIN-777' })
    expect(JSON.parse(createCall().body).fields).toMatchObject({
      issuetype: { name: 'Defect' }, priority: { name: 'Low' }, labels: ['ai-discovered'],
      customfield_10040: { value: 'Yes' }, customfield_10422: { name: '26.12' }, customfield_10044: '11.6.1200.01647',
    })
  })

  it("Jira refuses a field: JIRA_FAILED, the result reason is Jira's field error", async () => {
    setLibraryVersion({ value: '11.6.1200.01647', source: 'console:L12' })
    expect(await file({ FAKE_JIRA_SEARCH: 'miss', FAKE_JIRA_CREATE: 'version' })).toMatchObject({ exitCode: 2, error: 'JIRA_FAILED', status: 'failed' })
    expect(readJson(resultFile())).toMatchObject({ status: 'failed', reason: 'jira issue create failed: customfield_10422: The Release value must be an object' })
  })

  it('a custom field the jira-cli config does not know: FILE_FAILED before any Jira call, no pending marker', async () => {
    setLibraryVersion({ value: '11.6.1200.01647', source: 'console:L12' })
    writeProfile({ project: 'BCIN', issueType: 'Defect', labels: ['ai-discovered'], custom: { 'fix-version': '26.12' } })
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(out).toMatchObject({ exitCode: 1, error: 'FILE_FAILED', status: 'failed', reason: expect.stringContaining('custom field fix-version') })
    expect(fakeCalls(fake)).toEqual([])
    expect(existsSync(markerFile())).toBe(false)
  })

  it('no resolved Library build: FILE_FAILED before any Jira call, no pending marker, the result names the missing field', async () => {
    setLibraryVersion({ unresolved: 'no Library version line in the console' })
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' })
    expect(out).toMatchObject({ exitCode: 1, error: 'FILE_FAILED', status: 'failed' })
    expect(fakeCalls(fake)).toEqual([])
    expect(existsSync(markerFile())).toBe(false)
    expect(readJson(resultFile())).toMatchObject({ status: 'failed', reason: expect.stringContaining('server.libraryVersion') })
    expect(linked()).toEqual([])
  })
})

describe('refusals: nothing is attempted, no result file', () => {
  it('without the jira approval (ticket: awaiting approval)', async () => {
    writeTicket()
    expect(await file({ FAKE_JIRA_SEARCH: 'miss' })).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED', actionState: 'awaiting-approval' })
    expect(fakeCalls(fake)).toEqual([])
    expect(existsSync(resultFile())).toBe(false)
  })

  it('with handoff.jira not configured (project / issue type unset)', async () => {
    writeProfile(null)
    expect(await approveJira()).toMatchObject({ exitCode: 0 })
    writeTicket()
    expect(await file({ FAKE_JIRA_SEARCH: 'miss' })).toMatchObject({ exitCode: 1, error: 'JIRA_NOT_CONFIGURED' })
    expect(fakeCalls(fake)).toEqual([])
    expect(existsSync(resultFile())).toBe(false)
  })

  it('usage, not a run, a case of another run', async () => {
    expect(await fileCommand(['--run', dir], deps())).toMatchObject({ exitCode: 1, error: 'USAGE' })
    expect(await fileCommand(['--run', join(root, 'nope'), '--case', PROD], deps())).toMatchObject({ exitCode: 1, error: 'NOT_A_RUN' })
    expect(await fileCommand(['--run', dir, '--case', 'reporteditor:2026-11-01:wdio-jenkins:Menubar:TC85654'], deps())).toMatchObject({ exitCode: 1, error: 'CASE_NOT_IN_RUN' })
    expect(await fileCommand(['--run', dir, '--case', `${RUN}:wdio-jenkins:Menubar:TC0`], deps())).toMatchObject({ exitCode: 1, error: 'CASE_NOT_FOUND' })
  })

  it('attack: under a scheduled session, any case other than the session case is refused (AUTOMATION_REVIEW_SESSION_CASE)', async () => {
    await approveJira()
    writeTicket()
    expect(await file({ AUTOMATION_REVIEW_SESSION_CASE: `${RUN}:wdio-jenkins:Menubar:TC1` })).toMatchObject({ exitCode: 1, error: 'SESSION_CASE' })
    expect(jiraVerbs()).toEqual([])
    expect(existsSync(resultFile())).toBe(false)
  })
})

// The scheduler records a session that ended without a result (SPEC-actions "Clarified in F5"): result file only.
describe('run.sh file --status failed --reason', () => {
  it('writes the failed result, calls no Jira, needs the approved state', async () => {
    expect(await fileCommand(['--run', dir, '--case', PROD, '--status', 'failed', '--reason', 'session ended without a result (exit 1)'], deps())).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED' })
    await approveJira()
    const out = await fileCommand(['--run', dir, '--case', PROD, '--status', 'failed', '--reason', 'session ended without a result (exit 1)'], deps())
    expect(out).toMatchObject({ exitCode: 0, status: 'failed', reason: 'session ended without a result (exit 1)' })
    expect(readJson(resultFile())).toEqual({ status: 'failed', reason: 'session ended without a result (exit 1)', at: '2026-11-19T07:00:00Z' })
    expect(jiraVerbs()).toEqual([])
    expect(rowOf('TC85654')).toContain('ticket: failed')
  })

  it('usage: --status takes failed only and needs --reason', () => {
    expect(parseFileArgs(['--run', '/r', '--case', PROD, '--status', 'filed', '--reason', 'x'])).toMatchObject({ ok: false })
    expect(parseFileArgs(['--run', '/r', '--case', PROD, '--status', 'failed'])).toMatchObject({ ok: false })
  })
})

// SPEC-verify-areview-cost D5: the file verb stamps automation-review-file in the run folder around its Jira work.
describe('session stamps (automation-review-file)', () => {
  const recorder = (result = { ok: true }) => {
    const calls = []
    return { calls, stampIo: { stamp: async (a) => { calls.push(a); return result }, hasSessionStamp: () => false } }
  }

  it('a filing is stamped start then end in the run folder; the line carries no warnings', async () => {
    await approveJira()
    writeTicket()
    const { calls, stampIo } = recorder()
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' }, { stampIo })
    expect(out).toMatchObject({ exitCode: 0, status: 'filed' })
    expect(out.warnings).toBeUndefined()
    expect(calls).toEqual([{ skill: FILE_SKILL, runDir: dir, phase: 'start' }, { skill: FILE_SKILL, runDir: dir, phase: 'end' }])
  })

  it('a Jira failure still gets its end stamp', async () => {
    await approveJira()
    writeTicket()
    const { calls, stampIo } = recorder()
    expect(await file({ FAKE_JIRA_SEARCH: 'miss', FAKE_JIRA_CREATE: 'fail' }, { stampIo })).toMatchObject({ exitCode: 2, error: 'JIRA_FAILED' })
    expect(calls.map((c) => c.phase)).toEqual(['start', 'end'])
  })

  it('writes the Codex filing attempt after closing its receipt window', async () => {
    expect(await approveJira()).toMatchObject({ exitCode: 0 })
    writeTicket()
    const stampIo = {
      stamp: async ({ phase }) => {
        mkdirSync(join(dir, 'receipts'), { recursive: true })
        writeFileSync(join(dir, 'receipts', 'session-codex-file-test.json'), JSON.stringify({
          skill: FILE_SKILL, runtime: 'codex', sessionId: 'file-test', startedAt: '2026-11-19T06:59:00Z',
          endedAt: phase === 'end' ? '2026-11-19T07:00:00Z' : null,
        }))
        return { ok: true }
      },
    }
    expect(await file({ FAKE_JIRA_SEARCH: 'miss' }, { stampIo })).toMatchObject({ exitCode: 0 })
    const review = readTaskMetrics(dir).find(({ record }) => record.task_type === 'review_run')?.record
    expect(review.attempts).toContainEqual(expect.objectContaining({ kind: 'file', elapsed_seconds: 60 }))
  })

  it('a refusal (nothing attempted) is not stamped', async () => {
    writeTicket()
    const { calls, stampIo } = recorder()
    expect(await file({ FAKE_JIRA_SEARCH: 'miss' }, { stampIo })).toMatchObject({ exitCode: 1, error: 'NOT_APPROVED' })
    expect(calls).toEqual([])
  })

  it('a failed stamp is a warning on the line; the filing and its exit code are unchanged', async () => {
    await approveJira()
    writeTicket()
    const { stampIo } = recorder({ ok: false, warning: 'stamp start: timed out after 10000 ms' })
    const out = await file({ FAKE_JIRA_SEARCH: 'miss' }, { stampIo })
    expect(out).toMatchObject({ exitCode: 0, status: 'filed', jira: 'BCIN-777' })
    expect(out.warnings).toEqual(['stamp start: timed out after 10000 ms', 'stamp start: timed out after 10000 ms'])
  })

  it('writes a real stamp through the CLI: receipts/session-claude-<id>.json, skill automation-review-file, ended', async () => {
    await approveJira()
    writeTicket()
    const stampIo = createStampIo({ env: { CLAUDE_CODE_SESSION_ID: 'sess-file' } })
    expect(await file({ FAKE_JIRA_SEARCH: 'miss' }, { stampIo })).toMatchObject({ exitCode: 0 })
    const stamp = readJson(join(dir, 'receipts', 'session-claude-sess-file.json'))
    expect(stamp).toMatchObject({ skill: 'automation-review-file', runtime: 'claude', sessionId: 'sess-file' })
    expect(stamp.endedAt).toEqual(expect.any(String))
  })
})
