// I/O: reading the comments of closed MOSS PRs (SPEC-feature-delivery §4, T5) through the in-process gh
// fake. One read per PR (core API, not paced by the search pacer), at most 4 in flight; a failed read is a
// warning with the PR left unread (read again next time), never a throw.
import { describe, expect, it } from 'vitest'
import { COMMENT_CONCURRENCY, readCloseComments } from '../../../lib/readers/delivery/closeCommentsRead.mjs'
import { hitsByKey } from '../../../lib/readers/delivery/prSearch.mjs'
import { fakeGh, ghWorld, goldenHits } from './fakeGh.mjs'

const MOSS = 'svs-moss_mstr'
const KEYS = ['BCIN-10864', 'BCIN-10865', 'BCIN-10866', 'BCIN-10867', 'BCIN-10868', 'BCIN-10870', 'BCIN-10875', 'BCIN-10887', 'BCIN-10911', 'BCIN-10935', 'BCIN-10936']
const byKey = () => [...hitsByKey(goldenHits(), KEYS, ['mstr-kiai', 'mstr-modules']).byKey].map(([key, prs]) => ({ key, prs }))
const comment = (entries, number) => entries.flatMap((e) => e.prs).find((p) => p.number === number)

describe('readCloseComments: golden BCIN-6386', () => {
  it('reads the 6 closed MOSS PRs once each, read-only, and sets their closeComment; no other PR is touched', async () => {
    const calls = []
    const out = await readCloseComments({ run: fakeGh(ghWorld(), calls), entries: byKey(), mossLogin: MOSS })
    expect(calls.map((a) => `${a[4]}#${a[2]}`).sort()).toEqual([
      'mstr-kiai/react-report-editor#1898', 'mstr-kiai/react-report-editor#1900', 'mstr-kiai/react-report-editor#1916',
      'mstr-kiai/web-dossier#25611', 'mstr-kiai/workstation-homescreen-admin#939', 'mstr-kiai/workstation-homescreen-admin#944',
    ])
    expect(calls.every((a) => a.join(' ').startsWith('pr view ') && a.at(-1) === 'comments')).toBe(true)
    expect(comment(out.entries, 25611).closeComment).toEqual({ author: 'svs-moss_mstr', createdAt: '2026-11-19T09:30:00Z', body: 'Closing: BCIN-10868 was resolved as Will Not Fix.' })
    expect(comment(out.entries, 939).closeComment).toMatchObject({ author: 'kawang_mstr', body: 'Not valid. close' })
    expect(comment(out.entries, 1900).closeComment).toBeNull()
    expect(Object.hasOwn(comment(out.entries, 1899), 'closeComment')).toBe(false)
    expect(Object.hasOwn(comment(out.entries, 17539), 'closeComment')).toBe(false)
    expect(out).toMatchObject({ warnings: [], read: 6, failed: 0 })
  })

  it('a PR already read is not read again', async () => {
    const calls = []
    const first = await readCloseComments({ run: fakeGh(ghWorld()), entries: byKey(), mossLogin: MOSS })
    const again = await readCloseComments({ run: fakeGh(ghWorld(), calls), entries: first.entries, mossLogin: MOSS })
    expect(calls).toEqual([])
    expect(again.entries).toEqual(first.entries)
  })

  it('a failed read: closeComment left unset (read next time), one warning with the count, never a throw', async () => {
    const world = ghWorld({ commentsFail: ['mstr-kiai/workstation-homescreen-admin#944', 'mstr-kiai/react-report-editor#1916'] })
    const out = await readCloseComments({ run: fakeGh(world), entries: byKey(), mossLogin: MOSS })
    expect(Object.hasOwn(comment(out.entries, 944), 'closeComment')).toBe(false)
    expect(comment(out.entries, 939).closeComment).toMatchObject({ author: 'kawang_mstr' })
    expect(out.warnings).toEqual([{ code: 'GITHUB_COMMENTS_FAILED', prs: 2, error: 'HTTP 502: Bad Gateway' }])
    expect(out).toMatchObject({ read: 4, failed: 2 })
  })

  it('a malformed answer counts as failed', async () => {
    const world = ghWorld({ comments: { ...ghWorld().comments, 'mstr-kiai/workstation-homescreen-admin#944': ['nope'] } })
    const out = await readCloseComments({ run: fakeGh(world), entries: byKey(), mossLogin: MOSS })
    expect(Object.hasOwn(comment(out.entries, 944), 'closeComment')).toBe(false)
    expect(out.warnings).toEqual([{ code: 'GITHUB_COMMENTS_FAILED', prs: 1, error: 'MALFORMED_COMMENTS' }])
  })

  it('at most 4 reads in flight', async () => {
    expect(COMMENT_CONCURRENCY).toBe(4)
    const state = { now: 0, max: 0 }
    const slow = async (args) => {
      state.now += 1
      state.max = Math.max(state.max, state.now)
      await new Promise((done) => { setTimeout(done, 5) })
      state.now -= 1
      return fakeGh(ghWorld())(args)
    }
    await readCloseComments({ run: slow, entries: byKey(), mossLogin: MOSS })
    expect(state.max).toBe(4)
  })
})
