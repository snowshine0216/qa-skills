// P4.2: today's defect-verify comments on a key, from local receipts and from Jira.
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import {
  adfText, collectToday, dayOf, jiraTodayComments, mergeComments, receiptTodayComments, resolveTz, runCommentToday,
} from '../../lib/verify/commentToday.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'

const SKILL_ROOT = resolve(import.meta.dirname, '..', '..', '..')
const KEY_DIR = '/main/output/defect-verify/BCIN-1'
const RUN_A = `${KEY_DIR}/20261128T0100Z-claude`
const RUN_B = `${KEY_DIR}/20261127T0100Z-claude`
const NOW = new Date('2026-11-28T09:00:00.000Z')
const adf = (...texts) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: texts.map((text) => ({ type: 'text', text })) }] })
const jc = (id, created, accountId, body) => ({ id, created, author: { accountId }, body })

describe('dayOf', () => {
  it('is the calendar day in the given time zone', () => {
    expect(dayOf('2026-11-27T20:00:00.000Z', 'UTC')).toBe('2026-11-27')
    expect(dayOf('2026-11-27T20:00:00.000Z', 'Asia/Shanghai')).toBe('2026-11-28')
    expect(dayOf('2026-11-28T09:05:00.000+0800', 'UTC')).toBe('2026-11-28')
  })
  it('is null for a value that is not a date', () => {
    for (const v of [undefined, '', 'soon']) expect(dayOf(v, 'UTC')).toBeNull()
  })
})

describe('resolveTz', () => {
  it('prefers DEFECT_VERIFY_TZ, else the machine time zone', () => {
    expect(resolveTz({ DEFECT_VERIFY_TZ: 'Asia/Shanghai' }, 'UTC')).toEqual({ tz: 'Asia/Shanghai' })
    expect(resolveTz({}, 'Europe/Paris')).toEqual({ tz: 'Europe/Paris' })
  })
  it('rejects a name that is not an IANA time zone', () => {
    expect(resolveTz({ DEFECT_VERIFY_TZ: 'Mars/Base' }, 'UTC').error).toMatch(/DEFECT_VERIFY_TZ/)
  })
})

describe('adfText', () => {
  it('joins every text node, however deep', () => {
    const body = { type: 'doc', content: [{ type: 'panel', content: [adf('Posted by ', 'defect-verify (AI).')] }] }
    expect(adfText(body)).toContain('defect-verify (AI).')
  })
  it('is empty for anything that is not a node', () => {
    for (const v of [null, undefined, 3]) expect(adfText(v)).toBe('')
  })
})

describe('jiraTodayComments', () => {
  const comments = [
    jc('10', '2026-11-28T08:00:00.000+0000', 'me', adf('Posted by defect-verify (AI).')),
    jc('11', '2026-11-28T08:10:00.000+0000', 'other', adf('Posted by defect-verify (AI).')),
    jc('12', '2026-11-27T08:00:00.000+0000', 'me', adf('defect-verify')),
    jc('13', '2026-11-28T08:20:00.000+0000', 'me', adf('just a note')),
    { ...jc('14', '2026-11-28T08:30:00.000+0000', 'me', 'plain defect-verify') },
    { ...jc('15', '2026-11-28T08:40:00.000+0000', 'me', null), renderedBody: '<p>Posted by Defect-Verify</p>' },
  ]
  it('keeps the current user\'s comments of today that name defect-verify (ADF, string or rendered)', () => {
    expect(jiraTodayComments({ comments, accountId: 'me', day: '2026-11-28', tz: 'UTC' })).toEqual([
      { commentId: '10', createdAt: '2026-11-28T08:00:00.000+0000', source: 'jira' },
      { commentId: '14', createdAt: '2026-11-28T08:30:00.000+0000', source: 'jira' },
      { commentId: '15', createdAt: '2026-11-28T08:40:00.000+0000', source: 'jira' },
    ])
  })
})

describe('receiptTodayComments', () => {
  it('keeps receipts created today, with their run folder', () => {
    const receipts = [
      { runDir: RUN_A, receipt: { commentId: '20', createdAt: '2026-11-28T01:05:00.000Z' } },
      { runDir: RUN_B, receipt: { commentId: '21', createdAt: '2026-11-27T01:05:00.000Z' } },
      { runDir: RUN_B, receipt: { createdAt: '2026-11-28T01:05:00.000Z' } },
    ]
    expect(receiptTodayComments({ receipts, day: '2026-11-28', tz: 'UTC' })).toEqual([
      { commentId: '20', createdAt: '2026-11-28T01:05:00.000Z', source: 'receipt', runDir: RUN_A },
    ])
  })
})

describe('mergeComments', () => {
  it('dedupes by commentId (the receipt wins) and orders by time', () => {
    const local = [{ commentId: '20', createdAt: '2026-11-28T01:05:00.000Z', source: 'receipt', runDir: RUN_A }]
    const jira = [
      { commentId: '20', createdAt: '2026-11-28T01:05:01.000Z', source: 'jira' },
      { commentId: '9', createdAt: '2026-11-28T00:05:00.000Z', source: 'jira' },
    ]
    expect(mergeComments(local, jira).map((c) => [c.commentId, c.source])).toEqual([['9', 'jira'], ['20', 'receipt']])
  })
})

const fakeDeps = (over = {}) => {
  const calls = []
  return {
    calls,
    env: { DEFECT_VERIFY_TZ: 'UTC' },
    now: () => NOW,
    mainRoot: () => '/main',
    listDir: (p) => { calls.push(['list', p]); return ['20261128T0100Z-claude', '20261127T0100Z-claude', 'notes.txt'] },
    readJson: (p) => {
      if (p === `${RUN_A}/comment-receipt.json`) return { commentId: '20', createdAt: '2026-11-28T01:05:00.000Z' }
      throw new Error('ENOENT')
    },
    fetchComments: async (key) => { calls.push(['comments', key]); return [jc('30', '2026-11-28T02:00:00.000+0000', 'me', adf('defect-verify'))] },
    fetchMyself: async () => { calls.push(['myself']); return { accountId: 'me' } },
    ...over,
  }
}

describe('collectToday', () => {
  it('reads every sibling run receipt and the Jira comments', async () => {
    const d = fakeDeps()
    expect(await collectToday('BCIN-1', d)).toEqual({
      key: 'BCIN-1', day: '2026-11-28', tz: 'UTC',
      comments: [
        { commentId: '20', createdAt: '2026-11-28T01:05:00.000Z', source: 'receipt', runDir: RUN_A },
        { commentId: '30', createdAt: '2026-11-28T02:00:00.000+0000', source: 'jira' },
      ],
    })
    expect(d.calls).toContainEqual(['list', KEY_DIR])
    expect(d.calls).toContainEqual(['comments', 'BCIN-1'])
  })
  it('a Jira failure rejects', async () => {
    const d = fakeDeps({ fetchMyself: async () => { throw new Error('HTTP 401') } })
    await expect(collectToday('BCIN-1', d)).rejects.toThrow(/401/)
  })
})

describe('runCommentToday', () => {
  it('prints one line per comment', async () => {
    const res = await runCommentToday(['BCIN-1'], fakeDeps())
    expect(res.code).toBe(0)
    expect(res.stdout.trim().split('\n')).toHaveLength(2)
    expect(res.stdout).toMatch(/^20\t2026-11-28T01:05:00.000Z\treceipt\t/)
  })
  it('prints none when there is nothing today', async () => {
    const res = await runCommentToday(['BCIN-1'], fakeDeps({ listDir: () => [], fetchComments: async () => [] }))
    expect(res).toEqual({ code: 0, stdout: 'none\n', stderr: '' })
  })
  it('--json prints the result object', async () => {
    const res = await runCommentToday(['BCIN-1', '--json'], fakeDeps())
    expect(JSON.parse(res.stdout)).toMatchObject({ key: 'BCIN-1', day: '2026-11-28', tz: 'UTC' })
  })
  it('--run-dir lists the siblings of that run, and must belong to the key', async () => {
    const d = fakeDeps()
    expect((await runCommentToday(['BCIN-1', '--run-dir', RUN_A], d)).code).toBe(0)
    expect(d.calls).toContainEqual(['list', KEY_DIR])
    expect((await runCommentToday(['BCIN-2', '--run-dir', RUN_A], fakeDeps())).code).toBe(1)
  })
  it('a bad key or a bad DEFECT_VERIFY_TZ is a usage error', async () => {
    expect((await runCommentToday([], fakeDeps())).code).toBe(1)
    expect((await runCommentToday(['BCIN-1'], fakeDeps({ env: { DEFECT_VERIFY_TZ: 'Nope/Nope' } }))).code).toBe(1)
  })
  it('through the CLI a Jira failure exits 3', async () => {
    const res = await runVerify(['comment-today', 'BCIN-1'], fakeDeps({ fetchComments: async () => { throw new Error('HTTP 500') } }))
    expect(res.code).toBe(3)
    expect(res.stderr).toMatch(/Jira error.*500/)
  })
  it('verify.mjs comment-today without a key exits 1', () => {
    const r = spawnSync(process.execPath, ['scripts/verify.mjs', 'comment-today'], { cwd: SKILL_ROOT, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/comment-today/)
  }, 70000)
})
