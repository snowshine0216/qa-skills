// P4.3: one defect-verify comment a day per key in auto mode; --edit <id> edits today's in place.
import { describe, it, expect } from 'vitest'
import { commentOpenRefusal, dailyCommentRefusal, EDIT_FILE, writeEditTarget } from '../../lib/verify/dailyCommentGate.mjs'

const KEY_DIR = '/main/output/defect-verify/BCIN-1'
const RUN_DIR = `${KEY_DIR}/20261128T0900Z-claude`
const OLD_RUN = `${KEY_DIR}/20261128T0100Z-claude`

const fakeDeps = ({ mode = 'auto', receipts = {}, jira = [], results = { verdict: 'pass' }, ...over } = {}) => ({
  env: { DEFECT_VERIFY_TZ: 'UTC' },
  now: () => new Date('2026-11-28T09:30:00.000Z'),
  mainRoot: () => '/main',
  listDir: () => Object.keys(receipts).map((d) => d.split('/').pop()),
  readJson: (p) => {
    if (p.endsWith('/mode.json')) return { mode }
    if (p.endsWith('/results.json')) return results
    const receipt = receipts[p.replace(/\/comment-receipt\.json$/, '')]
    if (receipt) return receipt
    throw new Error('ENOENT')
  },
  fetchComments: async () => jira,
  fetchMyself: async () => ({ accountId: 'me' }),
  ...over,
})
const today = (commentId) => ({ commentId, createdAt: '2026-11-28T01:05:00.000Z' })
const mine = (id) => ({ id, created: '2026-11-28T02:00:00.000+0000', author: { accountId: 'me' }, body: 'Posted by defect-verify (AI).' })

describe('dailyCommentRefusal (open)', () => {
  it('passes when there is no comment today', async () => {
    expect(await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open' }, fakeDeps())).toBeNull()
  })
  it('refuses with the id and the --edit hint when a receipt of an earlier run exists', async () => {
    const res = await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open' }, fakeDeps({ receipts: { [OLD_RUN]: today('20') } }))
    expect(res).toEqual({
      code: 2, stdout: '',
      stderr: `defect-verify: refused: BCIN-1 already has today's defect-verify comment 20; edit it in place with: step ${RUN_DIR} comment open --edit 20\n`,
    })
  })
  it('a receipt in the same RUN_DIR from an earlier attempt still counts', async () => {
    const res = await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open' }, fakeDeps({ receipts: { [RUN_DIR]: today('21') } }))
    expect(res.stderr).toContain('comment 21;')
  })
  it('a Jira comment of today counts', async () => {
    const res = await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open' }, fakeDeps({ jira: [mine('30')] }))
    expect(res.stderr).toContain('comment 30;')
  })
  it('--edit with one of today\'s ids passes; any other id is refused', async () => {
    const d = fakeDeps({ jira: [mine('30')] })
    expect(await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open', edit: '30' }, d)).toBeNull()
    const res = await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open', edit: '31' }, d)
    expect(res.code).toBe(2)
    expect(res.stderr).toMatch(/refused: --edit 31 is not one of today's defect-verify comments on BCIN-1 \(30\)/)
  })
  it('a Jira read failure refuses: cannot prove no comment today', async () => {
    const res = await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open' }, fakeDeps({ fetchMyself: async () => { throw new Error('HTTP 401') } }))
    expect(res.code).toBe(2)
    expect(res.stderr).toMatch(/refused: cannot prove no comment today on BCIN-1: HTTP 401/)
  })
  it('missing Jira fetchers refuse an open (Jira unavailable)', async () => {
    const res = await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open' }, fakeDeps({ fetchComments: undefined }))
    expect(res.stderr).toMatch(/cannot prove no comment today.*Jira unavailable/)
  })
  it('an interactive run without --edit is not checked', async () => {
    const d = fakeDeps({ mode: 'interactive', receipts: { [OLD_RUN]: today('20') }, fetchComments: undefined })
    expect(await dailyCommentRefusal({ runDir: RUN_DIR, use: 'open' }, d)).toBeNull()
  })
})

describe('dailyCommentRefusal (post: comment --payload)', () => {
  it('refuses when a comment exists today', async () => {
    const res = await dailyCommentRefusal({ runDir: RUN_DIR, use: 'post' }, fakeDeps({ jira: [mine('30')] }))
    expect(res.code).toBe(2)
  })
  it('missing Jira fetchers do not refuse a post; a failing read does', async () => {
    expect(await dailyCommentRefusal({ runDir: RUN_DIR, use: 'post' }, fakeDeps({ fetchComments: undefined }))).toBeNull()
    const d = fakeDeps({ fetchComments: async () => { throw new Error('down') } })
    expect((await dailyCommentRefusal({ runDir: RUN_DIR, use: 'post' }, d)).code).toBe(2)
  })
})

describe('commentOpenRefusal (step comment open)', () => {
  it('checks only comment open', async () => {
    const d = fakeDeps({ jira: [mine('30')] })
    expect(await commentOpenRefusal({ runDir: RUN_DIR, name: 'verdict', action: 'open' }, d)).toBeNull()
    expect(await commentOpenRefusal({ runDir: RUN_DIR, name: 'comment', action: 'close' }, d)).toBeNull()
    expect((await commentOpenRefusal({ runDir: RUN_DIR, name: 'comment', action: 'open' }, d)).code).toBe(2)
  })
  it('auto mode: an unproven blocked verdict is refused before Jira is read', async () => {
    let read = false
    const d = fakeDeps({ results: { verdict: 'blocked' }, fetchComments: async () => { read = true; return [] } })
    const res = await commentOpenRefusal({ runDir: RUN_DIR, name: 'comment', action: 'open' }, d)
    expect(res.stderr).toMatch(/refused: .*blocked/)
    expect(read).toBe(false)
  })
  it('auto mode: an unproven not-testable verdict is refused before Jira is read (V3.2)', async () => {
    let read = false
    const d = fakeDeps({ results: { verdict: 'not-testable', not_testable: { category: 'other' } }, fetchComments: async () => { read = true; return [] } })
    const res = await commentOpenRefusal({ runDir: RUN_DIR, name: 'comment', action: 'open' }, d)
    expect(res.stderr).toMatch(/refused: .*not_testable\.reason/)
    expect(read).toBe(false)
  })
  it('interactive mode: a blocked verdict without evidence is not checked', async () => {
    const d = fakeDeps({ mode: 'interactive', results: { verdict: 'blocked' } })
    expect(await commentOpenRefusal({ runDir: RUN_DIR, name: 'comment', action: 'open' }, d)).toBeNull()
  })
})

describe('writeEditTarget', () => {
  it('writes comment-edit.json { commentId } and returns no warning', () => {
    const writes = []
    expect(writeEditTarget(RUN_DIR, '30', { writeJson: (p, v) => writes.push([p, v]) })).toBe('')
    expect(writes).toEqual([[`${RUN_DIR}/${EDIT_FILE}`, { commentId: '30' }]])
    expect(EDIT_FILE).toBe('comment-edit.json')
  })
  it('a failed write is a warning', () => {
    expect(writeEditTarget(RUN_DIR, '30', { writeJson: () => { throw new Error('EROFS') } })).toMatch(/warning.*EROFS/)
  })
})
