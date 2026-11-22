// Hand-check batches (SPEC-hand-check "Clarified (2026-11-22): batches, not a cap"), pure.
import { describe, expect, it } from 'vitest'
import {
  advancedHand, batchCaseIds, batchInfo, batchManifestFile, finalizedDeferred, nextBatch, retryManifestFile, splitBatches,
} from '../../lib/hand/batch.mjs'

const ids = (n) => Array.from({ length: n }, (_, i) => `r:wdio-jenkins:J:TC${i + 1}`)
const entry = (caseId) => ({ caseId, tcId: caseId.split(':').at(-1), slug: caseId.replaceAll(':', '_'), origin: 'run', siblings: [] })
const handOf = (n, size) => {
  const groups = splitBatches(ids(n), size)
  return {
    when: '2026-11-22', manifest: 'hand/manifest.json', manifestSha256: 'sha-1', batch: 1,
    batches: groups.map((caseIds, i) => ({ manifest: batchManifestFile(i + 1), manifestSha256: `sha-${i + 1}`, caseIds })),
    selection: { selected: ids(n).map(entry), blocked: [] },
  }
}

describe('splitBatches', () => {
  it('splits 10 checks at batch size 6 into 6 then 4, in order', () => {
    expect(splitBatches(ids(10), 6)).toEqual([ids(10).slice(0, 6), ids(10).slice(6)])
  })

  it('one batch when the checks fit, none when there is nothing', () => {
    expect(splitBatches(ids(3), 6)).toEqual([ids(3)])
    expect(splitBatches([], 6)).toEqual([])
  })
})

describe('manifest file names', () => {
  it('batch 1 keeps hand/manifest.json and hand/manifest-retry.json; later batches are numbered', () => {
    expect(batchManifestFile(1)).toBe('hand/manifest.json')
    expect(batchManifestFile(2)).toBe('hand/manifest-batch-2.json')
    expect(retryManifestFile(1)).toBe('hand/manifest-retry.json')
    expect(retryManifestFile(3)).toBe('hand/manifest-batch-3-retry.json')
  })
})

describe('the current batch', () => {
  it('names the caseIds of the batch awaiting outputs, and the batch position', () => {
    const hand = handOf(10, 6)
    expect(batchCaseIds(hand)).toEqual(ids(10).slice(0, 6))
    expect(batchInfo(hand)).toEqual({ index: 1, of: 2 })
    expect(nextBatch(hand)).toEqual(hand.batches[1])
  })

  it('a run recorded before batches: every selected check, one batch, no next', () => {
    const legacy = { manifest: 'hand/manifest.json', selection: { selected: ids(2).map(entry), blocked: [], deferred: [] } }
    expect(batchCaseIds(legacy)).toEqual(ids(2))
    expect(batchInfo(legacy)).toEqual({ index: 1, of: 1 })
    expect(nextBatch(legacy)).toBeNull()
  })
})

describe('advancedHand', () => {
  it('moves to the next batch: its manifest and sha, the results so far kept, the retry of the batch dropped', () => {
    const hand = { ...handOf(10, 6), retry: { manifest: 'hand/manifest-retry.json' }, recorded: [{ caseId: 'old' }] }
    const next = advancedHand(hand, [{ caseId: 'a' }, { caseId: 'b' }])
    expect(next).toMatchObject({ batch: 2, manifest: 'hand/manifest-batch-2.json', manifestSha256: 'sha-2', recorded: [{ caseId: 'old' }, { caseId: 'a' }, { caseId: 'b' }] })
    expect(next).not.toHaveProperty('retry')
    expect(hand.batch).toBe(1)
  })
})

describe('finalizedDeferred', () => {
  it('lists every check of a batch never dispatched as Deferred (finalized)', () => {
    const out = finalizedDeferred(handOf(10, 6))
    expect(out.map((d) => [d.caseId, d.reason])).toEqual(ids(10).slice(6).map((id) => [id, 'finalized']))
    expect(out[0]).toMatchObject({ tcId: 'TC7' })
  })

  it('nothing on the last batch', () => {
    expect(finalizedDeferred({ ...handOf(10, 6), batch: 2 })).toEqual([])
  })

  it('a run recorded before batches keeps its own deferred entries', () => {
    const legacy = { selection: { selected: [], blocked: [], deferred: [{ ...entry('r:wdio-jenkins:J:TC9'), reason: 'cap' }] } }
    expect(finalizedDeferred(legacy).map((d) => d.reason)).toEqual(['cap'])
  })
})
