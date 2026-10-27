import { mkdtempSync, realpathSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { acquireCandidates } from '../../lib/rca-candidates/acquire.mjs'
const issue = id => ({ id, key: `SYN-${id}`, fields: { summary: 'Synthetic current candidate' } })
const indexed = async () => ({ status: 'indexed' })
test('mid-pagination denial produces partial evidence and keeps prior current members, never false departures', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'rca-partial-'))
  try {
    const first = await acquireCandidates({ captureId: 'first' }, { fixtureRoot: root }, { request: async () => ({ issues: [issue('1')] }), intake: indexed })
    const request = async (_config, _method, _path, body) => {
      if (body.nextPageToken) throw Object.assign(new Error('raw provider password=do-not-record'), { status: 403 })
      return { issues: [issue('2')], nextPageToken: 'cursor' }
    }
    const result = await acquireCandidates({ captureId: 'partial', priorSnapshot: first.snapshot }, { fixtureRoot: root }, { request, intake: indexed })
    expect(result).toMatchObject({ captureStatus: 'partial', exitCode: 3 })
    const snapshot = JSON.parse(readFileSync(join(root, result.snapshot.path)))
    expect(snapshot.coverage).toMatchObject({ status: 'partial', terminalReached: false, pages: [{ issueCount: 1, terminal: false }] })
    expect(snapshot.items.map(item => item.metadata.currentMembership)).toEqual([true, true])
    expect(snapshot.lastGoodSnapshot).toEqual(first.snapshot)
    expect(JSON.stringify(snapshot)).not.toContain('do-not-record')
    const replay = await acquireCandidates({ captureId: 'partial', priorSnapshot: first.snapshot }, { fixtureRoot: root }, {
      request: () => { throw new Error('refetch disallowed') }, intake: indexed })
    expect(replay.replay).toBe(true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
test('unread sources publish failed receipts rather than empty complete snapshots', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'rca-failed-'))
  try {
    const result = await acquireCandidates({ captureId: 'failed' }, { fixtureRoot: root }, {
      request: async () => { throw Object.assign(new Error('sensitive provider error'), { status: 500 }) }, intake: indexed })
    expect(result).toMatchObject({ captureStatus: 'failed', exitCode: 3 })
    const snapshot = JSON.parse(readFileSync(join(root, result.snapshot.path)))
    expect(snapshot.coverage).toMatchObject({ status: 'failed', terminalReached: false })
    expect(snapshot.stageTotals).toEqual({ analysis: null, commissioned: null, posted: null })
    expect(snapshot.items).toEqual([])
    expect(snapshot.gaps).toContainEqual(expect.objectContaining({ code: 'selector-incomplete' }))
  } finally { rmSync(root, { recursive: true, force: true }) }
})
