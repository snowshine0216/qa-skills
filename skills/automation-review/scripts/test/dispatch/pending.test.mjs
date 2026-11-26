// The manifest awaiting outputs and each request's output status (#1268), pure.
import { describe, it, expect } from 'vitest'
import { awaitingManifest, dispatchTime, imageCount, outputStatus, pendingSummary, requestView } from '../../lib/dispatch/pending.mjs'

const AT = '2026-11-24T10:00:00Z'
const AT_MS = Date.parse(AT)

describe('awaitingManifest (run.json → the manifest whose outputs are awaited)', () => {
  it('awaiting-judgment: the judge manifest, dispatched at run.json judgment.preparedAt', () => {
    expect(awaitingManifest({ state: 'awaiting-judgment', judgment: { preparedAt: AT } })).toEqual({
      stage: 'judge', file: 'judgment/manifest.json', recorded: { at: AT, source: 'run.json judgment.preparedAt' },
    })
  })

  it('awaiting-repair: the judge repair manifest, dispatched at judgment.repair.preparedAt', () => {
    expect(awaitingManifest({ state: 'awaiting-repair', judgment: { preparedAt: 'x', repair: { preparedAt: AT } } })).toEqual({
      stage: 'judge-repair', file: 'judgment/repair/manifest.json', recorded: { at: AT, source: 'run.json judgment.repair.preparedAt' },
    })
  })

  it('awaiting-synthesis: the synth manifest, or inside the repair round the synth repair manifest', () => {
    expect(awaitingManifest({ state: 'awaiting-synthesis', synthesis: { preparedAt: AT } })).toEqual({
      stage: 'synth', file: 'judgment/synth-manifest.json', recorded: { at: AT, source: 'run.json synthesis.preparedAt' },
    })
    expect(awaitingManifest({ state: 'awaiting-synthesis', synthesis: { preparedAt: 'x', repair: { preparedAt: AT } } })).toEqual({
      stage: 'synth-repair', file: 'judgment/repair/synth-manifest.json', recorded: { at: AT, source: 'run.json synthesis.repair.preparedAt' },
    })
  })

  it('awaiting-hand, batch 1: hand/manifest.json, dispatched at hand.startedAt', () => {
    const hand = { startedAt: AT, manifest: 'hand/manifest.json', batch: 1, batches: [{}, {}] }
    expect(awaitingManifest({ state: 'awaiting-hand', hand })).toEqual({
      stage: 'hand', file: 'hand/manifest.json', batch: { index: 1, of: 2 }, recorded: { at: AT, source: 'run.json hand.startedAt' },
    })
  })

  it('a run recorded before batches is batch 1 of 1', () => {
    expect(awaitingManifest({ state: 'awaiting-hand', hand: { startedAt: AT, manifest: 'hand/manifest.json' } })).toMatchObject({ file: 'hand/manifest.json', batch: { index: 1, of: 1 } })
  })

  it('awaiting-hand, batch n > 1: its batch manifest, no recorded dispatch time (all batches are written at hand)', () => {
    const hand = { startedAt: AT, manifest: 'hand/manifest-batch-2.json', batch: 2, batches: [{}, {}, {}] }
    expect(awaitingManifest({ state: 'awaiting-hand', hand })).toEqual({ stage: 'hand', file: 'hand/manifest-batch-2.json', batch: { index: 2, of: 3 }, recorded: null })
  })

  it('a retry round: the batch\'s retry manifest, no recorded dispatch time', () => {
    expect(awaitingManifest({ state: 'awaiting-hand', hand: { startedAt: AT, manifest: 'hand/manifest.json', retry: { caseIds: ['a'] } } }))
      .toEqual({ stage: 'hand-retry', file: 'hand/manifest-retry.json', batch: { index: 1, of: 1 }, recorded: null })
    expect(awaitingManifest({ state: 'awaiting-hand', hand: { startedAt: AT, batch: 3, batches: [{}, {}, {}], manifest: 'hand/manifest-batch-3.json', retry: { caseIds: ['a'] } } }))
      .toMatchObject({ stage: 'hand-retry', file: 'hand/manifest-batch-3-retry.json', batch: { index: 3, of: 3 } })
  })

  it('nothing awaited: an awaiting-hand run that dispatched nothing, and every other state', () => {
    expect(awaitingManifest({ state: 'awaiting-hand', hand: { startedAt: AT, manifest: null } })).toBeNull()
    for (const state of ['gathered', 'judged', 'rendered', 'handed-off', 'hand-done', 're-rendered']) expect(awaitingManifest({ state })).toBeNull()
  })
})

describe('dispatchTime', () => {
  it('the recorded timestamp when there is one', () => {
    expect(dispatchTime({ at: AT, source: 'run.json judgment.preparedAt' }, AT_MS + 5000)).toEqual({ at: AT, ms: AT_MS, source: 'run.json judgment.preparedAt' })
  })

  it('else (none, or not a date) the manifest file\'s mtime', () => {
    expect(dispatchTime(null, AT_MS + 1500)).toEqual({ at: '2026-11-24T10:00:01.500Z', ms: AT_MS + 1500, source: 'manifest mtime' })
    expect(dispatchTime({ at: 'not a date', source: 'run.json hand.startedAt' }, AT_MS)).toEqual({ at: '2026-11-24T10:00:00.000Z', ms: AT_MS, source: 'manifest mtime' })
  })
})

describe('outputStatus', () => {
  it('missing (no file), written-since-dispatch (mtime at or after the dispatch), stale (older than the dispatch)', () => {
    expect(outputStatus(null, AT_MS)).toBe('missing')
    expect(outputStatus(AT_MS, AT_MS)).toBe('written-since-dispatch')
    expect(outputStatus(AT_MS + 1, AT_MS)).toBe('written-since-dispatch')
    expect(outputStatus(AT_MS - 1, AT_MS)).toBe('stale')
  })
})

describe('imageCount', () => {
  it('the images a judge input references, null when it has no images list', () => {
    expect(imageCount({ images: [{ path: 'a.png' }, { path: 'b.png' }] })).toBe(2)
    expect(imageCount({ images: [] })).toBe(0)
    expect(imageCount({})).toBeNull()
    expect(imageCount(null)).toBeNull()
  })
})

const judgeRequest = {
  dispatch: { agentName: 'automation-review-judge', args: { label: 'judge:A_1', task: 't', output_file: '/r/judgment/out/A_1.json' } },
  cluster: 'A#1', input: 'judgment/in/A_1.json', output: 'judgment/out/A_1.json', cases: 2, images: 3,
}
const handRequest = {
  dispatch: { agentName: 'automation-review-hand', args: { label: 'hand:c1', task: 't', output_file: '/r/hand/c1.json' } },
  caseId: 'reporteditor:2026-11-18:TC1', tcId: 'TC1', slug: 'c1', output: 'hand/c1.json',
}

describe('requestView', () => {
  it('a judge request: label, cluster, output_file and status; written ones carry no input facts', () => {
    expect(requestView({ request: judgeRequest, mtimeMs: AT_MS, dispatchMs: AT_MS })).toEqual({
      label: 'judge:A_1', cluster: 'A#1', output_file: '/r/judgment/out/A_1.json', status: 'written-since-dispatch', writtenAt: '2026-11-24T10:00:00.000Z',
    })
  })

  it('a missing or stale judge output names its frozen input: bytes and image count (item 2)', () => {
    const input = { file: 'judgment/in/A_1.json', bytes: 2048, images: 3 }
    expect(requestView({ request: judgeRequest, mtimeMs: null, dispatchMs: AT_MS, input })).toEqual({
      label: 'judge:A_1', cluster: 'A#1', output_file: '/r/judgment/out/A_1.json', status: 'missing', input,
    })
    expect(requestView({ request: judgeRequest, mtimeMs: AT_MS - 60_000, dispatchMs: AT_MS, input })).toMatchObject({ status: 'stale', writtenAt: '2026-11-24T09:59:00.000Z', input })
  })

  it('a hand request: label, caseId, output_file and status', () => {
    expect(requestView({ request: handRequest, mtimeMs: null, dispatchMs: AT_MS })).toEqual({
      label: 'hand:c1', caseId: 'reporteditor:2026-11-18:TC1', output_file: '/r/hand/c1.json', status: 'missing',
    })
  })

  it('a request without output_file falls back to nothing (status from the caller\'s stat)', () => {
    expect(requestView({ request: { output: 'x.json' }, mtimeMs: null, dispatchMs: AT_MS })).toEqual({ label: null, output_file: null, status: 'missing' })
  })
})

describe('pendingSummary', () => {
  it('counts each status; ready when nothing is missing or stale', () => {
    const views = [{ status: 'missing' }, { status: 'stale' }, { status: 'written-since-dispatch' }, { status: 'written-since-dispatch' }]
    expect(pendingSummary(views)).toEqual({ total: 4, missing: 1, written: 2, stale: 1, ready: false })
    expect(pendingSummary([{ status: 'written-since-dispatch' }])).toEqual({ total: 1, missing: 0, written: 1, stale: 0, ready: true })
    expect(pendingSummary([])).toEqual({ total: 0, missing: 0, written: 0, stale: 0, ready: true })
  })
})
