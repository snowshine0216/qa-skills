// One filing attempt with a recording jira io (the boundary object; file.test.mjs runs the real wrappers).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileAttempt } from '../../lib/file/attempt.mjs'
import { ticketPath } from '../../lib/file/evidenceIo.mjs'

const CASE = 'reporteditor:2026-11-18:wdio-jenkins:Menubar:TC85654'
const kase = { caseId: CASE, caseKey: 'wdio-jenkins:Menubar:TC85654', tcId: 'TC85654', job: 'Menubar', indicators: { evidence: 'hand/x/REPRO.md' } }
const where = { runId: 'reporteditor:2026-11-18', reviewDate: '2026-11-18' }
const fields = { project: 'BCIN', issueType: 'Bug', components: [], priority: null, assignee: null, labels: ['ai-discovered'] }
const TICKET = { summary: 'S', description: 'D', steps: '1. Open', expected: 'E', actual: 'A', environment: 'Env', comment: 'C' }

const recordingJira = (search) => {
  const calls = []
  const io = {
    search: async (a) => { calls.push(['search', a]); return search },
    create: async (a) => { calls.push(['create', a]); return { ok: true, key: 'BCIN-5' } },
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
    expect(calls[1][1]).toMatchObject({ fields, summary: 'S' })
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
