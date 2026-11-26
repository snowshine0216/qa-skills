// One fix PR's blame (SPEC-feature-delivery § 15.4, § 15.8): every branch of blameFix.mjs over the in-process fake gh.
import { describe, expect, it } from 'vitest'
import { blameFix } from '../../../lib/readers/delivery/blameFix.mjs'
import { fakeGh, ghWorld } from './fakeGh.mjs'

const BASE = '1'.repeat(40)
const HEAD = '3'.repeat(40)
const MB = '2'.repeat(40)
const OID = 'b7dbd5c6c9c082789ac6abed8d4665baf5c0b872'
const PR = { repo: 'mstr-kiai/server', number: 14314, url: 'https://github.com/mstr-kiai/server/pull/14314', closedAt: '2026-10-10T13:34:03Z', state: 'merged' }
const REF = 'mstr-kiai/server#14314'
const patch = '@@ -10,3 +10,3 @@\n a\n-b\n+c\n d'
const commit = (oid, title = 'BCIN-6100; export') => ({ oid, committedDate: '2026-07-03T03:05:01Z', messageHeadline: `${title} (#1)`, associatedPullRequests: { nodes: [{ number: 1, title, state: 'MERGED', baseRefName: 'm2021' }] } })
const world = (blame = {}) => ghWorld({
  hits: [],
  blame: {
    prs: { [REF]: { base: BASE, head: HEAD, ref: 'm2021', mergedAt: PR.closedAt, mergeBase: MB, files: [{ filename: 'src/a.cpp', status: 'modified', patch }] } },
    ranges: { [`mstr-kiai/server@${MB}:src/a.cpp`]: [{ startingLine: 1, endingLine: 50, commit: { oid: OID } }] },
    commits: { [OID]: commit(OID) },
    ...blame,
  },
})
const run = (w, calls = []) => blameFix(fakeGh(w, calls), PR)
const withPr = (extra) => ({ prs: { [REF]: { ...world().blame.prs[REF], ...extra } } })

describe('blameFix', () => {
  it('blames at the merge base and finds the change with its keys', async () => {
    const out = await run(world())
    expect(out).toMatchObject({ ok: true, value: { base: MB, files: 1, lines: 1, skipped: {}, changes: [{ number: 1, keys: ['BCIN-6100'], lines: 1 }] } })
  })

  it('a refused compare (404) or a malformed merge base falls back to the PR base', async () => {
    const refused = world({ fail: [`compare:${REF}`], failWith: 'HTTP 404: Not Found', ranges: { [`mstr-kiai/server@${BASE}:src/a.cpp`]: [{ startingLine: 1, endingLine: 50, commit: { oid: OID } }] } })
    expect((await run(refused)).value.base).toBe(BASE)
    const malformed = world({ ...withPr({ mergeBase: 'nope' }), ranges: refused.blame.ranges })
    expect((await run(malformed)).value.base).toBe(BASE)
  })

  it('a transient compare failure fails the PR', async () => {
    expect(await run(world({ fail: [`compare:${REF}`] }))).toEqual({ ok: false, error: 'HTTP 502: Bad Gateway', transient: true, rateLimited: false })
  })

  it('a PR answer without shas is MALFORMED_PR; a failed files read fails the PR', async () => {
    expect(await run(world(withPr({ base: 'nope' })))).toEqual({ ok: false, error: 'MALFORMED_PR', transient: false, rateLimited: false })
    expect(await run(world({ fail: [`files:${REF}`] }))).toMatchObject({ ok: false, transient: true })
  })

  it('a blame failing with 500 fails the PR; a secondary rate limit says so; a plain 403 does not', async () => {
    const file = `mstr-kiai/server@${MB}:src/a.cpp`
    expect(await run(world({ fail: [file], failWith: 'HTTP 500: Internal Server Error' }))).toMatchObject({ ok: false, transient: true, rateLimited: false })
    expect(await run(world({ fail: [file], failWith: 'HTTP 403: You have exceeded a secondary rate limit.' }))).toMatchObject({ ok: false, rateLimited: true })
    expect(await run(world({ fail: [file], failWith: 'HTTP 403: Resource not accessible by integration' }))).toMatchObject({ ok: false, rateLimited: false })
  })

  it('a blame that times out once and then answers is used; GitHub\'s in-band timeout text counts too', async () => {
    const file = `mstr-kiai/server@${MB}:src/a.cpp`
    const calls = []
    expect(await run(world({ failOnce: [file], failWith: 'gh: HTTP 504' }), calls)).toMatchObject({ ok: true, value: { files: 1, lines: 1 } })
    expect(calls.filter((a) => a[1] === 'graphql')).toHaveLength(3)
    const inBand = 'GraphQL: Something went wrong while executing your query. This may be the result of a timeout'
    expect(await run(world({ fail: [file], failWith: inBand }))).toMatchObject({ ok: true, value: { skipped: { 'blame-timeout': 1 } } })
  })

  it('a failed commit lookup fails the PR (never cached without its keys)', async () => {
    expect(await run(world({ fail: ['commits'], failWith: 'GraphQL: Field error' }))).toMatchObject({ ok: false, transient: false })
  })

  it('more than 50 blamed commits take two lookups, and every commit resolves', async () => {
    const oids = Array.from({ length: 60 }, (_, i) => (i + 1).toString(16).padStart(40, 'a'))
    const lines = Array.from({ length: 60 }, (_, i) => ` l${i}`)
    const big = `@@ -1,60 +1,0 @@\n${lines.map((l) => `-${l}`).join('\n')}`
    const w = world({
      ...withPr({ files: [{ filename: 'src/a.cpp', status: 'modified', patch: big }] }),
      ranges: { [`mstr-kiai/server@${MB}:src/a.cpp`]: oids.map((oid, i) => ({ startingLine: i + 1, endingLine: i + 1, commit: { oid } })) },
      commits: Object.fromEntries(oids.map((oid, i) => [oid, commit(oid, `BCIN-${7000 + i}; x`)])),
    })
    const calls = []
    const out = await run(w, calls)
    expect(calls.filter((a) => a[1] === 'graphql' && !String(a[3]).includes('blame('))).toHaveLength(2)
    expect(out.value.changes).toHaveLength(1) // every commit is associated with PR #1 → one change
    expect(out.value.lines).toBe(60)
  })

  it('a range whose commit id is not 40 hex characters leaves the file out (never throws)', async () => {
    const w = world({ ranges: { [`mstr-kiai/server@${MB}:src/a.cpp`]: [{ startingLine: 1, endingLine: 50, commit: { oid: 'NOTHEX' } }] } })
    expect(await run(w)).toMatchObject({ ok: true, value: { files: 0, skipped: { 'not-blamed': 1 } } })
  })
})
