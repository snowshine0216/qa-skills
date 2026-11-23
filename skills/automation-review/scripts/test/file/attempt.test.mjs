// One filing attempt with a recording jira io (the boundary object; file.test.mjs runs the real wrappers).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileAttempt } from '../../lib/file/attempt.mjs'
import { ticketPath } from '../../lib/file/evidenceIo.mjs'

const CASE = 'reporteditor:2026-11-18:wdio-jenkins:Menubar:TC85654'
const kase = { caseId: CASE, caseKey: 'wdio-jenkins:Menubar:TC85654', tcId: 'TC85654', job: 'Menubar', indicators: { evidence: 'hand/x/REPRO.md' } }
const where = { runId: 'reporteditor:2026-11-18', reviewDate: '2026-11-18' }
const fields = { project: 'BCIN', issueType: 'Bug', components: [], priority: null, assignee: null, labels: ['ai-discovered'] }
const TICKET = { summary: 'S', description: 'D', steps: '1. Open', expected: 'E', actual: 'A', environment: 'Env', comment: 'C' }

const CONFIG = [
  { name: 'Regression', key: 'customfield_10040', datatype: 'option' },
  { name: 'Build Number', key: 'customfield_10044', datatype: 'string' },
  { name: 'Release', key: 'customfield_10422', datatype: 'version' },
]

// The create call records the payload file's content (the temp folder is gone after the attempt).
const recordingJira = (search, { config = { ok: true, fields: CONFIG }, users = { ok: true, ids: ['acc-1'] } } = {}) => {
  const calls = []
  const io = {
    search: async (a) => { calls.push(['search', a]); return search },
    create: async (a) => { calls.push(['create', { ...a, payload: JSON.parse(readFileSync(a.payloadFile, 'utf8')) }]); return { ok: true, key: 'BCIN-5' } },
    users: async (a) => { calls.push(['users', a]); return users },
    customFields: async () => config,
    comment: async (a) => { calls.push(['comment', a]); return { ok: true } },
    attach: async (a) => { calls.push(['attach', a]); return { ok: true, attached: a.files } },
  }
  return { io, calls }
}

let dir
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ar-attempt-'))
  mkdirSync(join(dir, 'hand', 'x'), { recursive: true })
  writeFileSync(join(dir, 'hand', 'x', 'REPRO.md'), 'Actual: A\n')
  writeFileSync(join(dir, 'hand', 'x', 'attempt-1.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  mkdirSync(join(dir, 'handoff', 'jira'), { recursive: true })
  writeFileSync(join(dir, ticketPath(CASE)), JSON.stringify(TICKET))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const attempt = (jira, over = {}) => fileAttempt({ runDir: dir, kase, where, fields, jira, secrets: [], ...over })

describe('fileAttempt', () => {
  // Security L10: the pending marker is written right before the one Jira write (comment or create), never earlier.
  it('calls beforeWrite right before the comment, naming the key, and right before the create', async () => {
    const hit = recordingJira({ ok: true, keys: ['BCIN-9', 'BCIN-3'] })
    await attempt(hit.io, { beforeWrite: async (info) => { hit.calls.push(['mark', info]) } })
    expect(hit.calls.map((c) => c[0])).toEqual(['search', 'mark', 'comment', 'attach'])
    expect(hit.calls[1][1]).toEqual({ action: 'comment', key: 'BCIN-3' })
    const miss = recordingJira({ ok: true, keys: [] })
    await attempt(miss.io, { beforeWrite: async (info) => { miss.calls.push(['mark', info]) } })
    expect(miss.calls.map((c) => c[0])).toEqual(['search', 'mark', 'create', 'attach'])
    expect(miss.calls[1][1]).toEqual({ action: 'create' })
  })

  it('a hit: one comment on the oldest key, then the screenshots; never a create', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: ['BCIN-9', 'BCIN-3'] })
    expect(await attempt(io)).toMatchObject({ status: 'linked', key: 'BCIN-3', mode: 'linked-existing', commented: true })
    expect(calls.map((c) => c[0])).toEqual(['search', 'comment', 'attach'])
    expect(calls[2][1]).toEqual({ key: 'BCIN-3', files: [join(dir, 'hand/x/attempt-1.png')] })
  })

  it('a miss: create with the fields and the summary, then attach', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] })
    expect(await attempt(io)).toMatchObject({ status: 'filed', key: 'BCIN-5', mode: 'filed', commented: false })
    expect(calls.map((c) => c[0])).toEqual(['search', 'create', 'attach'])
    expect(calls[1][1]).toMatchObject({ project: 'BCIN', payload: { fields: { project: { key: 'BCIN' }, issuetype: { name: 'Bug' }, summary: 'S', labels: ['ai-discovered'] } } })
    expect(calls[1][1].payload.fields.description).toMatchObject({ version: 1, type: 'doc' })
    expect(JSON.stringify(calls[1][1].payload.fields.description)).toContain('Test case: TC85654 (Menubar)')
  })

  // SPEC-duplicates-and-login L1: the case's login goes into the create payload only, after the checks (the password is
  // one of the secrets, so a body holding it would fail them).
  it('a miss: the description has the login line under Environment, though the password is a secret value', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] })
    const account = { user: { value: 'qa_tester', source: 'spec:L4' }, password: { value: 'Pw-Login-77', source: 'spec:L5', secret: true } }
    expect(await attempt(io, { kase: { ...kase, account }, secrets: ['Pw-Login-77'] })).toMatchObject({ status: 'filed', key: 'BCIN-5' })
    const nodes = calls[1][1].payload.fields.description.content
    const at = nodes.findIndex((n) => n.type === 'heading' && n.content[0].text === 'Evidence')
    expect(nodes[at - 1]).toEqual({ type: 'paragraph', content: [{ type: 'text', text: 'Login: qa_tester / Pw-Login-77' }] })
    expect(nodes[at - 3]).toMatchObject({ type: 'heading', content: [{ text: 'Environment' }] })
  })

  it('a refused create whose error echoes the description: the reason never holds the password', async () => {
    const { io } = recordingJira({ ok: true, keys: [] })
    const echoing = { ...io, create: async () => ({ ok: false, reason: 'jira issue create failed: description: Login: qa_tester / Pw-Login-77 is too long' }) }
    const account = { user: { value: 'qa_tester', source: 'spec:L4' }, password: { value: 'Pw-Login-77', source: 'spec:L5', secret: true } }
    expect(await attempt(echoing, { kase: { ...kase, account } })).toEqual({
      status: 'failed', kind: 'jira', reason: 'jira issue create failed: description: Login: qa_tester / [redacted] is too long',
    })
  })

  it('the create call gets the password as an extra secret (redacted before the 300-char cut, review 7)', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] })
    const account = { user: { value: 'qa_tester', source: 'spec:L4' }, password: { value: 'Pw-Login-77', source: 'spec:L5', secret: true } }
    await attempt(io, { kase: { ...kase, account }, secrets: ['Pw-Login-77'] })
    expect(calls.find((c) => c[0] === 'create')[1].secrets).toEqual(['Pw-Login-77'])
    const { io: plain, calls: none } = recordingJira({ ok: true, keys: [] })
    await attempt(plain, { kase: { ...kase, account: { user: account.user, password: { value: '', source: 'spec:L5' } } } })
    expect(none.find((c) => c[0] === 'create')[1].secrets).toEqual([])
  })

  it('a hit: the evidence comment has no login line', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: ['BCIN-3'] })
    let body = null
    const reading = { ...io, comment: async (a) => { body = readFileSync(a.bodyFile, 'utf8'); return io.comment(a) } }
    const account = { user: { value: 'qa_tester', source: 'spec:L4' }, password: { value: 'Pw-Login-77', source: 'spec:L5', secret: true } }
    expect(await attempt(reading, { kase: { ...kase, account }, secrets: ['Pw-Login-77'] })).toMatchObject({ status: 'linked' })
    expect(calls.map((c) => c[0])).toEqual(['search', 'comment', 'attach'])
    expect(body).not.toContain('Login:')
    expect(body).not.toContain('Pw-Login-77')
  })

  it('a validation failure never reaches Jira; neither does a missing REPRO.md', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] })
    writeFileSync(join(dir, ticketPath(CASE)), JSON.stringify({ ...TICKET, comment: 'TBD' }))
    expect(await attempt(io)).toMatchObject({ status: 'failed', kind: 'validation', errors: ['comment: contains a template placeholder'] })
    writeFileSync(join(dir, ticketPath(CASE)), JSON.stringify(TICKET))
    expect(await attempt(io, { kase: { ...kase, indicators: { evidence: null } } })).toMatchObject({ status: 'failed', kind: 'validation' })
    expect(calls).toEqual([])
  })

  it('a REPRO line holding a secret fails the composed body', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] })
    writeFileSync(join(dir, 'hand', 'x', 'REPRO.md'), 'Actual: typed Zz-Secret-9 into the box\n')
    expect(await attempt(io, { secrets: ['Zz-Secret-9'] })).toMatchObject({ status: 'failed', kind: 'validation', errors: ['comment body: holds a secret value', 'description body: holds a secret value'] })
    expect(calls).toEqual([])
  })

  it('a search failure is a jira failure', async () => {
    const { io } = recordingJira({ ok: false, reason: 'jira search failed: 401' })
    expect(await attempt(io)).toEqual({ status: 'failed', kind: 'jira', reason: 'jira search failed: 401' })
  })
})

describe('fileAttempt: custom fields and the assignee', () => {
  const bcin = { ...fields, issueType: 'Defect', custom: { regression: 'Yes', release: '26.12' }, buildNumber: 'build-number' }
  const built = { ...kase, server: { libraryVersion: { value: '11.6.1200.01647', source: 'console:L9' } } }

  it('the custom fields by id, serialized per the jira-cli config datatype', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] })
    expect(await attempt(io, { fields: bcin, kase: built })).toMatchObject({ status: 'filed', key: 'BCIN-5' })
    expect(calls[1][1].payload.fields).toMatchObject({
      customfield_10040: { value: 'Yes' }, customfield_10422: { name: '26.12' }, customfield_10044: '11.6.1200.01647',
    })
  })

  it('a custom field missing from the jira-cli config: validation failure naming it, before any Jira call', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] })
    const out = await attempt(io, { fields: { ...bcin, custom: { regresion: 'Yes' } }, kase: built })
    expect(out).toMatchObject({ status: 'failed', kind: 'validation', reason: expect.stringContaining('custom field regresion') })
    expect(calls).toEqual([])
  })

  it('an unreadable jira-cli config: validation failure, no Jira call', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] }, { config: { ok: false, reason: 'jira-cli config not readable: /x' } })
    expect(await attempt(io, { fields: bcin, kase: built })).toMatchObject({ status: 'failed', kind: 'validation', reason: 'jira-cli config not readable: /x' })
    expect(calls).toEqual([])
  })

  it('a configured assignee is looked up before the pending marker and sent as its account id', async () => {
    const { io, calls } = recordingJira({ ok: true, keys: [] })
    await attempt(io, { fields: { ...fields, assignee: 'qa@example.com' }, beforeWrite: async (info) => { calls.push(['mark', info]) } })
    expect(calls.map((c) => c[0])).toEqual(['search', 'users', 'mark', 'create', 'attach'])
    expect(calls[1][1]).toBe('qa@example.com')
    expect(calls[3][1].payload.fields.assignee).toEqual({ accountId: 'acc-1' })
  })

  it('an assignee matching no single user is a validation failure; a lookup error a jira failure; neither writes', async () => {
    const none = recordingJira({ ok: true, keys: [] }, { users: { ok: true, ids: [] } })
    expect(await attempt(none.io, { fields: { ...fields, assignee: 'nobody' } })).toMatchObject({
      status: 'failed', kind: 'validation', reason: 'handoff.jira.assignee nobody matches 0 Jira users (needs exactly one)',
    })
    const error = recordingJira({ ok: true, keys: [] }, { users: { ok: false, reason: 'jira user lookup failed: 401' } })
    expect(await attempt(error.io, { fields: { ...fields, assignee: 'qa' } })).toEqual({ status: 'failed', kind: 'jira', reason: 'jira user lookup failed: 401' })
    expect([...none.calls, ...error.calls].map((c) => c[0])).toEqual(['search', 'users', 'search', 'users'])
  })
})
