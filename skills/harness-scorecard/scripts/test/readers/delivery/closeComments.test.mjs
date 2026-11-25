// The close comment of a closed MOSS PR (SPEC-feature-delivery §4 delivery-pr closeComment, T5). Pure:
// the last comment not from a deploy or CI bot, trimmed, whitespace collapsed, at most 300 characters.
import { describe, expect, it } from 'vitest'
import { commentsArgs } from '../../../lib/readers/github/queries.mjs'
import {
  closeCommentOf, isBotLogin, needsComment, prRef, withComments, withKnownComments, CLOSE_COMMENT_MAX,
} from '../../../lib/readers/delivery/closeComments.mjs'
import { fixture } from './fakeJira.mjs'

const COMMENTS = fixture('gh-pr-comments-BCIN-6386')
const MOSS = 'svs-moss_mstr'
const pr = (number, state, extra = {}) => ({ repo: 'mstr-kiai/workstation-homescreen-admin', number, url: 'u', author: MOSS, state, createdAt: '2026-11-17T08:00:00Z', closedAt: '2026-11-18T08:00:00Z', labels: [], ...extra })

describe('commentsArgs', () => {
  it('a read-only `gh pr view <n> -R <repo> --json comments`', () => {
    expect(commentsArgs({ repo: 'mstr-kiai/web-dossier', number: 25611 })).toEqual(['pr', 'view', '25611', '-R', 'mstr-kiai/web-dossier', '--json', 'comments'])
  })
})

describe('isBotLogin', () => {
  it('webbuilder_mstr and any [bot] login are bots; people and MOSS are not', () => {
    expect(isBotLogin('webbuilder_mstr')).toBe(true)
    expect(isBotLogin('github-actions[bot]')).toBe(true)
    expect(isBotLogin('svs-moss_mstr')).toBe(false)
    expect(isBotLogin('enli_mstr')).toBe(false)
  })
})

describe('closeCommentOf', () => {
  it('golden: #25611 → MOSS\'s own closing line (the earlier webbuilder deploy comment skipped)', () => {
    expect(closeCommentOf(COMMENTS['mstr-kiai/web-dossier#25611'])).toEqual({
      author: 'svs-moss_mstr', createdAt: '2026-11-19T09:30:00Z', body: 'Closing: BCIN-10868 was resolved as Will Not Fix.',
    })
  })

  it('golden: #1898 → enli_mstr (a later [bot] comment skipped); #944 whitespace collapsed', () => {
    expect(closeCommentOf(COMMENTS['mstr-kiai/react-report-editor#1898'])).toMatchObject({ author: 'enli_mstr', body: 'existing behavior for DM remove from report. close' })
    expect(closeCommentOf(COMMENTS['mstr-kiai/workstation-homescreen-admin#944'])).toEqual({
      author: 'enli_mstr', createdAt: '2026-11-21T09:58:00Z', body: 'string will update automatically. close PR',
    })
  })

  it('only bot comments, none at all, or a malformed value → null', () => {
    expect(closeCommentOf(COMMENTS['mstr-kiai/react-report-editor#1900'])).toBeNull()
    expect(closeCommentOf({ comments: [] })).toBeNull()
    expect(closeCommentOf(null)).toBeNull()
    expect(closeCommentOf({ comments: [{ author: { login: 'enli_mstr' }, body: '   ', createdAt: '2026-11-21T09:58:00Z' }] })).toBeNull()
  })

  it('a long body is cut to 300 characters', () => {
    const long = { comments: [{ author: { login: 'enli_mstr' }, body: 'x'.repeat(400), createdAt: '2026-11-21T09:58:00Z' }] }
    expect(closeCommentOf(long).body).toHaveLength(CLOSE_COMMENT_MAX)
    expect(CLOSE_COMMENT_MAX).toBe(300)
  })
})

describe('needsComment', () => {
  it('a closed (unmerged) MOSS PR not read yet; never a merged, open or person\'s PR, never one already read', () => {
    expect(needsComment(pr(944, 'closed'), MOSS)).toBe(true)
    expect(needsComment(pr(944, 'merged'), MOSS)).toBe(false)
    expect(needsComment(pr(944, 'open'), MOSS)).toBe(false)
    expect(needsComment(pr(944, 'closed', { author: 'kawang_mstr' }), MOSS)).toBe(false)
    expect(needsComment(pr(944, 'closed', { closeComment: null }), MOSS)).toBe(false)
  })
})

describe('withKnownComments / withComments', () => {
  it('a re-searched closed PR keeps the comment the cache already holds; the inputs are not changed', () => {
    const known = { author: 'enli_mstr', createdAt: '2026-11-21T09:58:00Z', body: 'close' }
    const cache = Object.freeze({ version: 1, keys: Object.freeze({ 'BCIN-10936': { searchedAt: 'x', prs: [pr(944, 'closed', { closeComment: known })] } }) })
    const found = new Map([['BCIN-10936', [pr(944, 'closed'), pr(17589, 'merged')]], ['BCIN-1', [pr(1, 'closed')]]])
    const out = withKnownComments(found, cache)
    expect(out.get('BCIN-10936')[0].closeComment).toEqual(known)
    expect(Object.hasOwn(out.get('BCIN-10936')[1], 'closeComment')).toBe(false)
    expect(Object.hasOwn(out.get('BCIN-1')[0], 'closeComment')).toBe(false)
    expect(Object.hasOwn(found.get('BCIN-10936')[0], 'closeComment')).toBe(false)
  })

  it('withComments sets the read comments by repo#number on every entry carrying that PR', () => {
    const entries = [{ key: 'BCIN-1', prs: [pr(944, 'closed')] }, { key: 'BCIN-2', prs: [pr(944, 'closed'), pr(17589, 'merged')] }]
    const read = new Map([[prRef(pr(944, 'closed')), null]])
    const out = withComments(entries, read)
    expect(out.map((e) => e.prs.map((p) => Object.hasOwn(p, 'closeComment')))).toEqual([[true], [true, false]])
    expect(Object.hasOwn(entries[0].prs[0], 'closeComment')).toBe(false)
  })
})

describe('isBotLogin: scanners are bots too (2026-11-24 real check: collabservice#5906)', () => {
  it('treats the AWS security agent as a bot', () => {
    expect(isBotLogin('aws-security-agent')).toBe(true)
    expect(isBotLogin('enli_mstr')).toBe(false)
  })
})

describe('needsComment: a cached bot comment is read again', () => {
  const base = { author: 'svs-moss_mstr', state: 'closed' }
  it('re-reads when the cached close comment came from a bot', () => {
    expect(needsComment({ ...base, closeComment: { author: 'aws-security-agent', createdAt: '2026-11-07T00:00:00Z', body: 'No issues identified.' } }, 'svs-moss_mstr')).toBe(true)
  })
  it('keeps a cached comment from a person, and a cached null', () => {
    expect(needsComment({ ...base, closeComment: { author: 'enli_mstr', createdAt: '2026-11-18T00:00:00Z', body: 'close' } }, 'svs-moss_mstr')).toBe(false)
    expect(needsComment({ ...base, closeComment: null }, 'svs-moss_mstr')).toBe(false)
  })
})
