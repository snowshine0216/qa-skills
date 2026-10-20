import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { DAY1, DAY1_BATCH, DAY1_LATER, DAY2, DAY2_BATCH, DAY3_BATCH, DETAILS, FIRST_ITEMS, FIRST_PULLS, PRS, answer,
  confirmSpace } from './fixtures/confirm-space.mjs'
import { pullDetail } from '../collection/fixtures/github-package.mjs'

// T13-02 (spec (b)/(c), amendments R2 and R6): confirm-batch writes one numbered batch of the merged in-scope PRs
// whose current facts have no confirmation, and returns the lines QA Progress Reporter posts.
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const open = options => { const space = confirmSpace(options); spaces.push(space); return space }

const LINES = {
  helpers: '#206 docs/helpers · unknown (no-match) · assisted: no · fixed – / not fixed – · LOC 2 (+1/−1)',
  coverage: '#202 qa/QAC-0001-grid · new-automation (branch) · assisted: no · fixed – / not fixed – · LOC 849 (+849/−0)',
  fix: '#201 fix/export-oracles-20261020 · ai-fix (results-block) · assisted: no · fixed 2 / not fixed 1 · LOC 269 (+230/−39)',
  unread: 'unread: #208 (detail unavailable, HTTP 404)',
}

async function firstBatch(space) {
  await space.collectPrs(DAY1)
  return space.batch(DAY1_BATCH)
}

test('T13-02 R6 the first batch numbers every unconfirmed PR by number descending; never-read PRs are info lines', async () => {
  const space = open()
  const batch = await firstBatch(space)
  expect(batch).toMatchObject({ exitCode: 0, operation: 'confirm-batch', batchId: '2026-10-21-1', written: true })
  expect(batch.lines).toEqual(['Batch 2026-10-21-1', `P1 ${LINES.helpers}`, `P2 ${LINES.coverage}`, `P3 ${LINES.fix}`, LINES.unread])
  expect(batch.items.map(item => [item.itemNo, item.subject, item.ref, item.number])).toEqual([
    ['P1', 'pr', 'mstr-kiai/web-dossier#206', 206], ['P2', 'pr', 'mstr-kiai/web-dossier#202', 202],
    ['P3', 'pr', 'mstr-kiai/web-dossier#201', 201]])
  expect(batch.items[2]).toMatchObject({ factsDigest: expect.stringMatching(/^[0-9a-f]{64}$/),
    suggestionRevision: expect.any(String), firstAskedIn: '2026-10-21-1',
    shown: { kind: 'ai-fix', kindBasis: 'results-block', humanAssisted: false, tcsFixedCount: 2, tcsNotFixedCount: 1, loc: 269,
      tcsFixed: ['TC00001_01', 'TC00002_02'], tcsNotFixed: [{ id: 'TC00003_03', reason: 'product defect QAC-0002' }] } })
  expect(Object.keys(space.storeBytes())).toContain('qp-batch-2026-10-21-1.json')
})

test('T13-02 R6 a rerun with the same open items returns the existing batch and writes nothing', async () => {
  const space = open()
  const first = await firstBatch(space)
  const before = space.storeHash()
  for (const now of [DAY1_BATCH, DAY1_LATER]) {
    const again = await space.batch(now)
    expect(again).toMatchObject({ exitCode: 0, batchId: '2026-10-21-1', written: false, lines: first.lines })
    expect(space.storeHash()).toBe(before)
  }
})

test('T13-02 R6 a same-day rerun after the open items changed writes the next seq', async () => {
  const space = open()
  await firstBatch(space)
  await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'P3')])
  const second = await space.batch(DAY1_LATER)
  expect(second).toMatchObject({ batchId: '2026-10-21-2', written: true })
  expect(second.lines).toEqual(['Batch 2026-10-21-2', `P1 ${LINES.helpers}`, `P2 ${LINES.coverage}`, LINES.unread])
})

test('T13-02 R6 an empty batch stores no record and returns "Nothing to confirm"', async () => {
  const space = open()
  await space.collectPrs(DAY1, [PRS.fix], [DETAILS.fix])
  await space.batch(DAY1_BATCH)
  await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'P1')])
  const before = space.storeHash()
  const empty = await space.batch(DAY2_BATCH)
  expect(empty).toMatchObject({ exitCode: 0, batchId: null, written: false, items: [], lines: ['Nothing to confirm'] })
  expect(space.storeHash()).toBe(before)
  const nothingAtAll = open()
  expect(await nothingAtAll.batch(DAY1_BATCH)).toMatchObject({ exitCode: 0, batchId: null, lines: ['Nothing to confirm'] })
  expect(nothingAtAll.storeBytes()).toEqual({})
})

test('T13-02 R6 unanswered and refused items carry over first, oldest first, with "(from MM-DD)"; new items follow', async () => {
  const space = open()
  await firstBatch(space)
  // P2 refused (blank counts); P1 and P3 unanswered.
  const refused = await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'P2')])
  expect(refused.refused).toEqual([{ batchId: '2026-10-21-1', itemNo: 'P2', number: 202, code: 'COUNTS_REQUIRED' }])
  await space.collectPrs(DAY2, [...FIRST_ITEMS, PRS.late], [...FIRST_PULLS, DETAILS.late])
  const day2 = await space.batch(DAY2_BATCH)
  expect(day2.lines).toEqual(['Batch 2026-10-22-1', `P1 ${LINES.helpers} (from 10-21)`, `P2 ${LINES.coverage} (from 10-21)`,
    `P3 ${LINES.fix} (from 10-21)`,
    'P4 #209 fix/later-20261021 · ai-fix (branch) · assisted: no · fixed – / not fixed – · LOC 12 (+10/−2)', LINES.unread])
  expect(day2.items.map(item => item.firstAskedIn)).toEqual(['2026-10-21-1', '2026-10-21-1', '2026-10-21-1', '2026-10-22-1'])
  // Day 3: #209 (first asked 10-22) now comes after the 10-21 items.
  const day3 = await space.batch(DAY3_BATCH)
  expect(day3.lines.slice(1, 5).map(line => line.slice(0, 7))).toEqual(['P1 #206', 'P2 #202', 'P3 #201', 'P4 #209'])
  expect(day3.lines[4]).toMatch(/\(from 10-22\)$/)
})

test('T13-02 R2 a stale read shows the last good facts, marked, and stays confirmable', async () => {
  const space = open()
  await space.collectPrs(DAY1, [PRS.fix], [DETAILS.fix])
  await space.collectPrs(DAY2, [{ ...PRS.fix, updated_at: '2026-10-21T02:00:00Z' }], [{ number: 201, error: { status: 502 } }])
  const batch = await space.batch(DAY2_BATCH)
  expect(batch.lines).toEqual(['Batch 2026-10-22-1', `P1 ${LINES.fix} · stale read (HTTP 502)`])
  expect(await space.confirm(DAY2_BATCH, [answer('2026-10-22-1', 'P1')])).toMatchObject({ exitCode: 0, refused: [] })
})

test('T13-02 confirm-batch refuses a malformed request before any write', async () => {
  const space = open()
  for (const input of [{ now: DAY1_BATCH }, { actor: 'qa-progress-reporter' }, { now: 'yesterday', actor: 'x' },
    { now: DAY1_BATCH, actor: 'x', extra: true }]) {
    expect(await space.run('confirm-batch', input)).toMatchObject({ exitCode: 1, error: 'INVALID_REQUEST' })
  }
  expect(space.storeBytes()).toEqual({})
})

// --- Review round (13:34) ------------------------------------------------------------------------------------
const BATCH_INDEX_FILE = 'qp-index-confirm-batches.json'
const historyOf = (space, name) => JSON.parse(space.storeBytes()[name]).history

test('T13-02 review B1b a rerun after an interrupted batch write (record saved, index not) reuses that batch and repairs the index', async () => {
  const space = open()
  const first = await firstBatch(space)
  rmSync(join(space.store, BATCH_INDEX_FILE))
  const rerun = await space.batch(DAY1_LATER)
  expect(rerun).toMatchObject({ exitCode: 0, batchId: '2026-10-21-1', written: false, lines: first.lines })
  expect(historyOf(space, BATCH_INDEX_FILE).at(-1).snapshot.entries).toEqual(['qp-batch-2026-10-21-1'])
  expect(historyOf(space, 'qp-batch-2026-10-21-1.json')).toHaveLength(1)
})

test('T13-02 review B1b after an interrupted batch write, a changed item set takes the next seq; the earlier batch is never revised', async () => {
  const space = open()
  await firstBatch(space)
  rmSync(join(space.store, BATCH_INDEX_FILE))
  await space.confirm(DAY1_LATER, [answer('2026-10-21-1', 'P3')])
  expect(await space.batch(DAY1_LATER)).toMatchObject({ exitCode: 0, batchId: '2026-10-21-2', written: true })
  expect(historyOf(space, 'qp-batch-2026-10-21-1.json')).toHaveLength(1)
  expect(historyOf(space, BATCH_INDEX_FILE).at(-1).snapshot.entries).toEqual(['qp-batch-2026-10-21-1', 'qp-batch-2026-10-21-2'])
})

test('T13-02 review N2 a same-day facts change (same PR numbers, new digest) writes a new batch', async () => {
  const space = open()
  await firstBatch(space)
  await space.collectPrs(DAY1_LATER, [...FIRST_ITEMS.filter(item => item.number !== 202), { ...PRS.coverage, updated_at: '2026-10-21T05:00:00Z' }],
    [pullDetail(202, { headRef: 'qa/QAC-0001-grid', additions: 900, deletions: 0, mergedAt: '2026-10-20T02:00:00Z', body: '' })])
  const second = await space.batch(DAY1_LATER)
  expect(second).toMatchObject({ batchId: '2026-10-21-2', written: true })
  expect(second.lines.find(line => line.includes('#202'))).toContain('LOC 900')
})
