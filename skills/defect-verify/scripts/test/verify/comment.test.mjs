import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { buildCommentReceipt, parseCommentResponse, runComment } from '../../lib/verify/comment.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')
const RUN_DIR = '/main/output/defect-verify/BCIN-1/20261126T0900Z-claude'
const PAYLOAD_TEXT = JSON.stringify({ body: { type: 'doc', version: 1, content: [] } })
const stage = (name, lifecycle, s) => ({ kind: 'stage', stage: name, lifecycle, ts: `2026-11-26T09:${s}.000Z` })
const APPROVED = [stage('approve-verdict', 'open', '01:00'), stage('approve-verdict', 'close', '02:00')]

const fakeDeps = (over = {}) => {
  const log = { traces: [], files: [], json: [], posted: [] }
  return {
    log,
    env: { JIRA_BASE_URL: 'https://example.atlassian.net' },
    now: () => new Date('2026-11-26T09:05:00.000Z'),
    isDir: () => true,
    readTrace: () => APPROVED,
    readText: () => PAYLOAD_TEXT,
    appendTrace: async (runDir, record) => { log.traces.push({ runDir, record }); return { written: true, errors: [] } },
    writeFile: (path, text) => { log.files.push({ path, text }) },
    writeJson: (path, value) => { log.json.push({ path, value }) },
    postComment: async (key, payload) => { log.posted.push({ key, payload }); return { key, id: '1105694' } },
    ...over,
  }
}
const args = (...extra) => ['BCIN-1', '--run-dir', RUN_DIR, '--payload', '/drafts/comment.json', ...extra]

describe('runComment', () => {
  it('posts, saves comment.json and the receipt, and records an ok comment step', async () => {
    const d = fakeDeps()
    const res = await runComment(args(), d)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('1105694')
    expect(d.log.posted).toEqual([{ key: 'BCIN-1', payload: '/drafts/comment.json' }])
    expect(d.log.files).toEqual([{ path: `${RUN_DIR}/comment.json`, text: PAYLOAD_TEXT }])
    expect(d.log.json).toEqual([{
      path: `${RUN_DIR}/comment-receipt.json`,
      value: {
        issue: 'BCIN-1', commentId: '1105694', url: 'https://example.atlassian.net/browse/BCIN-1?focusedCommentId=1105694',
        format: 'adf', payload: 'comment.json', createdAt: '2026-11-26T09:05:00.000Z',
      },
    }])
    expect(d.log.traces.map((t) => [t.record.stage, t.record.lifecycle])).toEqual([['comment', 'open'], ['comment', 'close']])
  })
  it('does not copy a payload that already is <RUN_DIR>/comment.json', async () => {
    const d = fakeDeps()
    const res = await runComment(['BCIN-1', '--run-dir', RUN_DIR, '--payload', `${RUN_DIR}/comment.json`], d)
    expect(res.code).toBe(0)
    expect(d.log.files).toEqual([])
  })
  it('a Jira failure closes the step failed with a note, exits 3 and writes no receipt', async () => {
    const d = fakeDeps({ postComment: async () => { throw new Error('HTTP 403') } })
    const res = await runComment(args(), d)
    expect(res.code).toBe(3)
    expect(res.stderr).toMatch(/HTTP 403/)
    expect(d.log.json).toEqual([])
    expect(d.log.traces.map((t) => t.record.lifecycle)).toEqual(['open', 'fail'])
    expect(d.log.traces[1].record.reason).toContain('HTTP 403')
  })
  it('is refused with exit 2, no post and no trace, until approve-verdict closed ok', async () => {
    const d = fakeDeps({ readTrace: () => [stage('approve-cases', 'open', '00:00'), stage('approve-cases', 'close', '00:30')] })
    const res = await runComment(args(), d)
    expect(res.code).toBe(2)
    expect(res.stderr.trim().split('\n')).toHaveLength(1)
    expect(res.stderr).toMatch(/approve-verdict/)
    expect(d.log).toEqual({ traces: [], files: [], json: [], posted: [] })
  })
  it('--dry-run prints key, payload and size and writes nothing', async () => {
    const d = fakeDeps()
    const res = await runComment(args('--dry-run'), d)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('BCIN-1')
    expect(res.stdout).toContain('/drafts/comment.json')
    expect(res.stdout).toContain(`${Buffer.byteLength(PAYLOAD_TEXT)} bytes`)
    expect(d.log).toEqual({ traces: [], files: [], json: [], posted: [] })
  })
  it('--dry-run still applies the gate', async () => {
    expect((await runComment(args('--dry-run'), fakeDeps({ readTrace: () => [] }))).code).toBe(2)
  })
  it('exits 1 on a bad key, run dir or payload, touching nothing', async () => {
    const cases = [
      [['bcin-1', '--run-dir', RUN_DIR, '--payload', '/p.json'], {}],
      [['BCIN-1', '--run-dir', '/tmp/x', '--payload', '/p.json'], {}],
      [['BCIN-1', '--run-dir', RUN_DIR, '--payload', '/p.json'], { isDir: () => false }],
      [['BCIN-1', '--run-dir', RUN_DIR], {}],
      [args(), { readText: () => { throw new Error('ENOENT') } }],
      [args(), { readText: () => 'not json' }],
      [args(), { readText: () => JSON.stringify({ to: [] }) }],
    ]
    for (const [argv, over] of cases) {
      const d = fakeDeps(over)
      const res = await runComment(argv, d)
      expect(res.code).toBe(1)
      expect(d.log).toEqual({ traces: [], files: [], json: [], posted: [] })
    }
  })
  it('a failed receipt write only warns', async () => {
    const res = await runComment(args(), fakeDeps({ writeJson: () => { throw new Error('read-only') } }))
    expect(res.code).toBe(0)
    expect(res.stderr).toMatch(/warning.*comment-receipt\.json.*read-only/)
  })
  it('is routed by runVerify', async () => {
    const res = await runVerify(['comment', ...args('--dry-run')], fakeDeps())
    expect(res.code).toBe(0)
  })
})

describe('runComment --posted (record-only, after the MCP HTML post)', () => {
  const OPEN = [...APPROVED, stage('comment', 'open', '03:00')]
  const recordDeps = (over = {}) => fakeDeps({
    readTrace: () => OPEN,
    isFile: () => false,
    postComment: async () => { throw new Error('record-only mode must never post') },
    ...over,
  })
  const posted = (...extra) => ['BCIN-1', '--run-dir', RUN_DIR, '--posted', '1105694', ...extra]

  it('writes the receipt and closes the open comment step ok, without any Jira call', async () => {
    const d = recordDeps()
    const res = await runComment(posted('--payload', '/drafts/comment.json'), d)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('1105694')
    expect(d.log.posted).toEqual([])
    expect(d.log.files).toEqual([{ path: `${RUN_DIR}/comment.json`, text: PAYLOAD_TEXT }])
    expect(d.log.json).toEqual([{
      path: `${RUN_DIR}/comment-receipt.json`,
      value: {
        issue: 'BCIN-1', commentId: '1105694', url: 'https://example.atlassian.net/browse/BCIN-1?focusedCommentId=1105694',
        format: 'html-mcp', payload: 'comment.json', createdAt: '2026-11-26T09:05:00.000Z',
      },
    }])
    expect(d.log.traces.map((t) => [t.record.stage, t.record.lifecycle])).toEqual([['comment', 'close']])
  })
  it('a given --url wins; no payload and no comment.json leaves payload out', async () => {
    const d = recordDeps({ env: {} })
    await runComment(posted('--url', 'https://jira.example/browse/BCIN-1?focusedCommentId=1105694'), d)
    expect(d.log.json[0].value).toEqual({
      issue: 'BCIN-1', commentId: '1105694', url: 'https://jira.example/browse/BCIN-1?focusedCommentId=1105694',
      format: 'html-mcp', createdAt: '2026-11-26T09:05:00.000Z',
    })
    expect(d.log.files).toEqual([])
  })
  it('without a url or JIRA_BASE_URL the receipt has no url; an existing comment.json is named', async () => {
    const d = recordDeps({ env: {}, isFile: (p) => p === `${RUN_DIR}/comment.json` })
    await runComment(posted(), d)
    expect(d.log.json[0].value).toEqual({ issue: 'BCIN-1', commentId: '1105694', format: 'html-mcp', payload: 'comment.json', createdAt: '2026-11-26T09:05:00.000Z' })
  })
  it('is refused with exit 2 and appends nothing when the comment step is not open', async () => {
    const notOpen = [APPROVED, [...APPROVED, stage('comment', 'open', '03:00'), stage('comment', 'close', '04:00')], []]
    for (const trace of notOpen) {
      const d = recordDeps({ readTrace: () => trace })
      const res = await runComment(posted('--payload', '/drafts/comment.json'), d)
      expect(res.code).toBe(2)
      expect(res.stderr.trim().split('\n')).toHaveLength(1)
      expect(res.stderr).toMatch(/comment step/)
      expect(d.log).toEqual({ traces: [], files: [], json: [], posted: [] })
    }
  })
  it('rejects a non-numeric comment id or a non-https url with exit 1', async () => {
    const bad = [
      ['BCIN-1', '--run-dir', RUN_DIR, '--posted', 'abc'],
      ['BCIN-1', '--run-dir', RUN_DIR, '--posted', '12a'],
      ['BCIN-1', '--run-dir', RUN_DIR, '--posted'],
      ['BCIN-1', '--run-dir', RUN_DIR, '--posted', '--dry-run'],
      posted('--url', 'http://jira.example/x'),
      posted('--url', 'not a url'),
    ]
    for (const argv of bad) {
      const d = recordDeps()
      expect((await runComment(argv, d)).code).toBe(1)
      expect(d.log).toEqual({ traces: [], files: [], json: [], posted: [] })
    }
  })
  it('--posted never sends the payload, and --url is refused without --posted', async () => {
    const d = recordDeps({ readTrace: () => OPEN, postComment: async (key, payload) => { d.log.posted.push({ key, payload }); return { key, id: '1' } } })
    await runComment(posted('--payload', '/drafts/comment.json'), d)
    expect(d.log.posted).toEqual([])
    const rest = fakeDeps()
    const res = await runComment(args('--url', 'https://jira.example/x'), rest)
    expect(res.code).toBe(1)
    expect(rest.log).toEqual({ traces: [], files: [], json: [], posted: [] })
  })
  it('--posted --dry-run validates, prints and writes nothing', async () => {
    const d = recordDeps()
    const res = await runComment(posted('--payload', '/drafts/comment.json', '--dry-run'), d)
    expect(res.code).toBe(0)
    expect(res.stdout).toContain('1105694')
    expect(d.log).toEqual({ traces: [], files: [], json: [], posted: [] })
    expect((await runComment(posted('--dry-run'), recordDeps({ readTrace: () => APPROVED }))).code).toBe(2)
  })
})

describe('parseCommentResponse and buildCommentReceipt', () => {
  it('reads the comment-jira.sh output', () => {
    expect(parseCommentResponse('{"key":"BCIN-1","id":"42"}\n')).toEqual({ key: 'BCIN-1', id: '42' })
  })
  it('throws when Jira returned no id', () => {
    expect(() => parseCommentResponse('{"key":"BCIN-1"}')).toThrow(/no comment id/)
    expect(() => parseCommentResponse('oops')).toThrow(/no comment id/)
  })
  it('leaves out the url without a Jira base url', () => {
    expect(buildCommentReceipt({ key: 'BCIN-1', id: '42', baseUrl: undefined, at: 't' })).toEqual({
      issue: 'BCIN-1', commentId: '42', format: 'adf', payload: 'comment.json', createdAt: 't',
    })
  })
})

describe('verify.mjs comment --dry-run', () => {
  it('validates the gate and writes nothing', { timeout: NODE_TIMEOUT_MS + 5000 }, () => {
    const root = mkdtempSync(join(tmpdir(), 'dv-comment-'))
    const runDir = join(root, 'output', 'defect-verify', 'BCIN-1', '20261126T0900Z-claude')
    mkdirSync(runDir, { recursive: true })
    const trace = APPROVED.map((r) => JSON.stringify({ schema_version: 1, ...r })).join('\n') + '\n'
    writeFileSync(join(runDir, 'trace.jsonl'), trace)
    const payload = join(root, 'draft.json')
    writeFileSync(payload, PAYLOAD_TEXT)
    const r = spawnSync(process.execPath, ['scripts/verify.mjs', 'comment', 'BCIN-1', '--run-dir', runDir, '--payload', payload, '--dry-run'], {
      cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      env: { PATH: process.env.PATH, HOME: root, QA_SKILLS_MAIN_ROOT: root },
    })
    expect(r.status).toBe(0)
    expect(r.stdout).toContain(`${Buffer.byteLength(PAYLOAD_TEXT)} bytes`)
    expect(readdirSync(runDir)).toEqual(['trace.jsonl'])
    expect(readFileSync(join(runDir, 'trace.jsonl'), 'utf8')).toBe(trace)
  })
})

describe('verify.mjs comment --posted (record-only, subprocess)', () => {
  it('records the MCP-posted comment: exit 0, receipt written, comment step closed', { timeout: NODE_TIMEOUT_MS + 5000 }, () => {
    const root = mkdtempSync(join(tmpdir(), 'dv-comment-rec-'))
    const runDir = join(root, 'output', 'defect-verify', 'BCIN-1', '20261126T0900Z-claude')
    mkdirSync(runDir, { recursive: true })
    const records = [...APPROVED, stage('comment', 'open', '03:00')]
    writeFileSync(join(runDir, 'trace.jsonl'), records.map((r) => JSON.stringify({ schema_version: 1, ...r })).join('\n') + '\n')
    const payload = join(root, 'draft.json')
    writeFileSync(payload, JSON.stringify({ html: '<p>Verified</p>' }))
    const r = spawnSync(process.execPath, ['scripts/verify.mjs', 'comment', 'BCIN-1', '--run-dir', runDir, '--posted', '12345', '--payload', payload], {
      cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      env: { PATH: process.env.PATH, HOME: root, QA_SKILLS_MAIN_ROOT: root },
    })
    expect(r.status).toBe(0)
    expect(JSON.parse(readFileSync(join(runDir, 'comment-receipt.json'), 'utf8'))).toMatchObject({ issue: 'BCIN-1', commentId: '12345', format: 'html-mcp', payload: 'comment.json' })
    const comment = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.stage === 'comment')
    expect(comment.map((x) => x.lifecycle)).toEqual(['open', 'close'])
  })
})

describe('runComment one comment a day (P4.3)', () => {
  const mine = (id) => ({ id, created: '2026-11-26T08:00:00.000+0000', author: { accountId: 'me' }, body: 'Posted by defect-verify (AI).' })
  const autoDeps = (jira, over = {}) => fakeDeps({
    env: { JIRA_BASE_URL: 'https://example.atlassian.net', DEFECT_VERIFY_TZ: 'UTC' },
    mainRoot: () => '/main',
    listDir: () => [],
    readJson: (p) => {
      if (p.endsWith('/mode.json')) return { mode: 'auto' }
      throw new Error('ENOENT')
    },
    fetchComments: async () => jira,
    fetchMyself: async () => ({ accountId: 'me' }),
    ...over,
  })
  it('auto mode: --payload is refused (exit 2) and posts nothing while today\'s comment exists, also on --dry-run', async () => {
    for (const extra of [[], ['--dry-run']]) {
      const d = autoDeps([mine('30')])
      const res = await runComment(args(...extra), d)
      expect(res.code).toBe(2)
      expect(res.stderr).toContain('comment 30;')
      expect(d.log).toEqual({ traces: [], files: [], json: [], posted: [] })
    }
  })
  it('auto mode: --payload posts when there is no comment today', async () => {
    const d = autoDeps([])
    expect((await runComment(args(), d)).code).toBe(0)
    expect(d.log.posted).toHaveLength(1)
  })
})

describe('runComment --posted after step comment open --edit (P4.3)', () => {
  const OPEN = [...APPROVED, stage('comment', 'open', '03:00')]
  const editDeps = (edit) => fakeDeps({
    readTrace: () => OPEN,
    isFile: () => false,
    readJson: (p) => {
      if (p === `${RUN_DIR}/comment-edit.json` && edit !== undefined) return { commentId: edit }
      throw new Error('ENOENT')
    },
  })
  const posted = ['BCIN-1', '--run-dir', RUN_DIR, '--posted', '1105694']
  it('marks the receipt edited when comment-edit.json names the posted id', async () => {
    const d = editDeps('1105694')
    expect((await runComment(posted, d)).code).toBe(0)
    expect(d.log.json[0].value).toMatchObject({ commentId: '1105694', edited: true })
  })
  it('leaves edited out for another id or no comment-edit.json', async () => {
    for (const edit of ['99', undefined]) {
      const d = editDeps(edit)
      await runComment(posted, d)
      expect(d.log.json[0].value).not.toHaveProperty('edited')
    }
  })
  it('buildCommentReceipt takes an optional edited flag', () => {
    expect(buildCommentReceipt({ key: 'BCIN-1', id: '42', at: 't', edited: true })).toMatchObject({ edited: true })
  })
})
