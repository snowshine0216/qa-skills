import { test, expect } from 'vitest'
import { mkdtempSync, realpathSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireCandidates } from '../../lib/rca-candidates/acquire.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
const issue = (id, key = `SYN-${id}`) => ({ id, key, fields: { summary: `Candidate ${id}` } })
const readSnapshot = (root, result) => JSON.parse(readFileSync(join(root, result.snapshot.path)))
const query = result => queryIndex({ dbPath: result.dbPath, stream: 'rca' })
const noRefetch = async () => { throw new Error('REPLAY_MUST_NOT_REFETCH') }
const completeRead = (root, input, issues, observedAt) => acquireCandidates(input, { fixtureRoot: root }, {
  clock: () => observedAt, request: async () => ({ issues }) })
async function initialCaptures(root) {
  const first = await completeRead(root, { captureId: 'first' }, [issue('1')], '2026-10-26T01:00:00Z')
  const partial = await acquireCandidates({ captureId: 'partial', priorSnapshot: first.snapshot }, { fixtureRoot: root }, {
    clock: () => '2026-10-26T02:00:00Z', request: async (_config, _method, _path, body) => {
      if (body.nextPageToken) throw Object.assign(new Error('denied'), { status: 403 })
      return { issues: [issue('2')], nextPageToken: 'cursor' }
    } })
  return { first, partial }
}
function assertSourceHashes(root, results) {
  for (const result of results) expect(sha256(readFileSync(join(root, result.snapshot.path)))).toBe(result.snapshot.sha256)
}

test('complete empty recovery retires every known current member after a partial 403 read through the real index', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'rca-membership-empty-')))
  try {
    const { first, partial } = await initialCaptures(root)
    expect([first.captureStatus, partial.captureStatus]).toEqual(['complete', 'partial'])
    const before = readSnapshot(root, partial)
    expect(before.items.map(item => item.metadata.currentMembership)).toEqual([true, true])
    expect(before.items.map(item => item.observedAt)).toEqual(['2026-10-26T01:00:00Z', '2026-10-26T02:00:00Z'])
    expect(before.lastGoodSnapshot).toEqual(first.snapshot)
    const input = { captureId: 'recovered', priorSnapshot: partial.snapshot }
    const recovered = await completeRead(root, input, [], '2026-10-26T03:00:00Z')
    const snapshot = readSnapshot(root, recovered)
    expect(recovered).toMatchObject({ exitCode: 0, captureStatus: 'complete', intakeStatus: 'indexed' })
    expect(snapshot.coverage).toMatchObject({ status: 'complete', terminalReached: true, pages: [{ issueCount: 0, terminal: true }] })
    expect(snapshot.items.map(item => [item.key, item.metadata.currentMembership])).toEqual([['SYN-1', false], ['SYN-2', false]])
    expect(snapshot.items.every(item => item.observedAt === '2026-10-26T03:00:00Z' && item.eventTime === null)).toBe(true)
    expect(snapshot.items.map(item => item.metadata.priorSourceRef)).toEqual(before.items.map(item => item.sourceRef))
    expect(snapshot.lastGoodSnapshot).toEqual(first.snapshot)
    const current = query(recovered)
    expect(current.items.map(item => [item.key, item.metadata.currentMembership])).toEqual([['SYN-1', false], ['SYN-2', false]])
    expect(current.items.map(item => item.revisions.length)).toEqual([3, 2])
    const replay = await acquireCandidates(input, { fixtureRoot: root }, { request: noRefetch })
    expect(replay).toMatchObject({ replay: true, snapshot: recovered.snapshot, exitCode: 0 })
    expect(query(replay)).toEqual(current)
    expect(snapshot.stageTotals).toEqual({ commissioned: null, analysis: null, posted: null })
    assertSourceHashes(root, [first, partial, recovered])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('complete recovery with one present member preserves aliases, prior evidence and A→B→A replay idempotency', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'rca-membership-return-')))
  try {
    const { first, partial } = await initialCaptures(root)
    const before = query(partial)
    const firstReplay = await acquireCandidates({ captureId: 'first' }, { fixtureRoot: root }, { request: noRefetch })
    expect(firstReplay).toMatchObject({ replay: true, snapshot: first.snapshot })
    expect(query(firstReplay)).toEqual(before)
    const input = { captureId: 'returned', priorSnapshot: partial.snapshot }
    const returned = await completeRead(root, input, [issue('1', 'MOVED-3')], '2026-10-26T03:00:00Z')
    const snapshot = readSnapshot(root, returned)
    expect(snapshot.lastGoodSnapshot).toEqual(first.snapshot)
    expect(snapshot.items[0]).toMatchObject({ key: 'MOVED-3', observedAt: '2026-10-26T03:00:00Z',
      eventTime: null, metadata: { currentMembership: true, aliases: ['MOVED-3', 'SYN-1'] } })
    expect(snapshot.items[1]).toMatchObject({ key: 'SYN-2', observedAt: '2026-10-26T03:00:00Z',
      eventTime: null, metadata: { currentMembership: false, aliases: ['SYN-2'] } })
    const current = query(returned)
    expect(current.items.map(item => [item.key, item.metadata.currentMembership])).toEqual([['MOVED-3', true], ['SYN-2', false]])
    expect(current.sources).toHaveLength(3)
    expect(current.items.map(item => item.revisions.length)).toEqual([3, 2])
    const replay = await acquireCandidates(input, { fixtureRoot: root }, { request: noRefetch })
    expect(replay).toMatchObject({ replay: true, snapshot: returned.snapshot, exitCode: 0 })
    expect(query(replay)).toEqual(current)
    assertSourceHashes(root, [first, partial, returned])
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('complete empty read of a changed selector window cannot retire prior membership after a partial read', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'rca-membership-scope-')))
  try {
    const { first, partial } = await initialCaptures(root)
    const changed = await completeRead(root, { captureId: 'changed', priorSnapshot: partial.snapshot,
      from: '2026-10-07', until: '2026-10-25' }, [], '2026-10-26T03:00:00Z')
    const snapshot = readSnapshot(root, changed)
    expect(changed).toMatchObject({ exitCode: 0, captureStatus: 'complete' })
    expect(snapshot.items).toEqual([])
    expect(snapshot.gaps).toContainEqual({ code: 'prior-query-incomparable' })
    expect(query(changed).items.map(item => [item.key, item.metadata.currentMembership, item.observedAt])).toEqual([
      ['SYN-1', true, '2026-10-26T01:00:00Z'], ['SYN-2', true, '2026-10-26T02:00:00Z'] ])
    assertSourceHashes(root, [first, partial, changed])
  } finally { rmSync(root, { recursive: true, force: true }) }
})
