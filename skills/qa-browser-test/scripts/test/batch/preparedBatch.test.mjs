import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import {
  buildPreparedBatch, computeBatchHash, validatePreparedBatch, PREPARED_BATCH_LAYOUT_VERSION,
} from '../../lib/batch/preparedBatch.mjs'

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function baseRequest(overrides = {}) {
  return {
    unit_id: 'scenario-01',
    generation: 1,
    lane: null,
    prompt: 'do the thing',
    output_path: '/run/scenarios/scenario-01/result.json',
    scratch_dir: '/run/scenarios/scenario-01/attempts/1/scratch',
    ...overrides,
  }
}

describe('buildPreparedBatch — canonical record shape', () => {
  it('stamps layout_version, manifest_content_hash, lane_mode, and a 64-char hex batch_hash', () => {
    const record = buildPreparedBatch({
      manifestContentHash: 'deadbeef',
      laneMode: 'serial',
      requests: [baseRequest()],
    })
    expect(record.layout_version).toBe(PREPARED_BATCH_LAYOUT_VERSION)
    expect(record.manifest_content_hash).toBe('deadbeef')
    expect(record.lane_mode).toBe('serial')
    expect(record.batch_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(record.requests).toHaveLength(1)
  })

  it('defaults manifest_content_hash to null when omitted (v1 runs with no frozen manifest)', () => {
    const record = buildPreparedBatch({ laneMode: 'serial', requests: [] })
    expect(record.manifest_content_hash).toBeNull()
  })

  it('computes prompt_sha256 from the request\'s own prompt, never trusting a caller-supplied value', () => {
    const record = buildPreparedBatch({
      laneMode: 'serial',
      requests: [baseRequest({ prompt: 'exact prompt body' })],
    })
    expect(record.requests[0].prompt_sha256).toBe(sha256('exact prompt body'))
  })

  it('preserves request array order — order is semantic, matching canonical-json.mjs\'s array contract', () => {
    const record = buildPreparedBatch({
      laneMode: 'serial',
      requests: [
        baseRequest({ unit_id: 'scenario-02' }),
        baseRequest({ unit_id: 'scenario-01' }),
      ],
    })
    expect(record.requests.map((r) => r.unit_id)).toEqual(['scenario-02', 'scenario-01'])
  })

  it('preserves the stable scenario attempt identity in the prepared record', () => {
    const first = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    const rebuilt = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    expect(first.requests[0].dispatch_identity).toEqual(rebuilt.requests[0].dispatch_identity)
    expect(first.requests[0].dispatch_identity).toMatchObject({
      kind: 'scenario', unit_id: 'scenario-01', generation: 1,
    })
  })
})

describe('computeBatchHash — stability + sensitivity', () => {
  it('is deterministic — the same logical record hashes the same way twice', () => {
    const build = () => buildPreparedBatch({ manifestContentHash: 'abc', laneMode: 'parallel', requests: [baseRequest()] })
    expect(build().batch_hash).toBe(build().batch_hash)
  })

  it('is stable under key reordering of the record passed to computeBatchHash directly', () => {
    const a = { layout_version: 1, manifest_content_hash: 'abc', lane_mode: 'serial', requests: [] }
    const b = { lane_mode: 'serial', requests: [], layout_version: 1, manifest_content_hash: 'abc' }
    expect(computeBatchHash(a)).toBe(computeBatchHash(b))
  })

  it('is stable under key reordering WITHIN a request object', () => {
    const reqA = baseRequest()
    const reqB = {
      scratch_dir: reqA.scratch_dir, output_path: reqA.output_path, prompt: reqA.prompt,
      lane: reqA.lane, generation: reqA.generation, unit_id: reqA.unit_id,
    }
    const recordA = { layout_version: 1, manifest_content_hash: null, lane_mode: 'serial', requests: [{ ...reqA, prompt_sha256: sha256(reqA.prompt) }] }
    const recordB = { layout_version: 1, manifest_content_hash: null, lane_mode: 'serial', requests: [{ ...reqB, prompt_sha256: sha256(reqB.prompt) }] }
    expect(computeBatchHash(recordA)).toBe(computeBatchHash(recordB))
  })

  it('excludes batch_hash itself from what it hashes (a hash cannot cover itself)', () => {
    const record = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    expect(computeBatchHash(record)).toBe(computeBatchHash({ ...record, batch_hash: 'stale-value-should-be-ignored' }))
  })

  it('changes when manifest_content_hash changes', () => {
    const a = buildPreparedBatch({ manifestContentHash: 'hash-a', laneMode: 'serial', requests: [baseRequest()] })
    const b = buildPreparedBatch({ manifestContentHash: 'hash-b', laneMode: 'serial', requests: [baseRequest()] })
    expect(a.batch_hash).not.toBe(b.batch_hash)
  })

  it('changes when lane_mode changes', () => {
    const a = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    const b = buildPreparedBatch({ laneMode: 'parallel', requests: [baseRequest()] })
    expect(a.batch_hash).not.toBe(b.batch_hash)
  })

  it('changes when any single request field changes: generation', () => {
    const a = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest({ generation: 1 })] })
    const b = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest({ generation: 2 })] })
    expect(a.batch_hash).not.toBe(b.batch_hash)
  })

  it('changes when any single request field changes: lane', () => {
    const a = buildPreparedBatch({ laneMode: 'parallel', requests: [baseRequest({ lane: 'lane-1' })] })
    const b = buildPreparedBatch({ laneMode: 'parallel', requests: [baseRequest({ lane: 'lane-2' })] })
    expect(a.batch_hash).not.toBe(b.batch_hash)
  })

  it('changes when any single request field changes: prompt (and therefore prompt_sha256)', () => {
    const a = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest({ prompt: 'prompt A' })] })
    const b = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest({ prompt: 'prompt B' })] })
    expect(a.batch_hash).not.toBe(b.batch_hash)
    expect(a.requests[0].prompt_sha256).not.toBe(b.requests[0].prompt_sha256)
  })

  it('changes when any single request field changes: output_path', () => {
    const a = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest({ output_path: '/run/a/result.json' })] })
    const b = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest({ output_path: '/run/b/result.json' })] })
    expect(a.batch_hash).not.toBe(b.batch_hash)
  })

  it('changes when any single request field changes: scratch_dir', () => {
    const a = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest({ scratch_dir: '/run/a/scratch' })] })
    const b = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest({ scratch_dir: '/run/b/scratch' })] })
    expect(a.batch_hash).not.toBe(b.batch_hash)
  })

  it('changes when the request array order changes (order is semantic)', () => {
    const a = buildPreparedBatch({
      laneMode: 'parallel',
      requests: [baseRequest({ unit_id: 'scenario-01' }), baseRequest({ unit_id: 'scenario-02' })],
    })
    const b = buildPreparedBatch({
      laneMode: 'parallel',
      requests: [baseRequest({ unit_id: 'scenario-02' }), baseRequest({ unit_id: 'scenario-01' })],
    })
    expect(a.batch_hash).not.toBe(b.batch_hash)
  })
})

describe('validatePreparedBatch — rejects structurally invalid records', () => {
  it('accepts a record built by buildPreparedBatch unchanged', () => {
    const record = buildPreparedBatch({ manifestContentHash: 'abc', laneMode: 'serial', requests: [baseRequest()] })
    expect(() => validatePreparedBatch(record)).not.toThrow()
  })

  it('rejects a missing unit_id', () => {
    const record = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    record.requests[0].unit_id = ''
    expect(() => validatePreparedBatch(record)).toThrow(/unit_id/)
  })

  it('rejects a missing prompt', () => {
    const record = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    record.requests[0].prompt = ''
    expect(() => validatePreparedBatch(record)).toThrow(/prompt/)
  })

  it('rejects a non-integer / zero generation', () => {
    const record = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    record.requests[0].generation = 0
    expect(() => validatePreparedBatch(record)).toThrow(/generation/)
  })

  it('rejects duplicated unit_ids', () => {
    const record = buildPreparedBatch({
      laneMode: 'parallel',
      requests: [baseRequest({ unit_id: 'scenario-01' }), baseRequest({ unit_id: 'scenario-01' })],
    })
    expect(() => validatePreparedBatch(record)).toThrow(/duplicated/)
  })

  it('rejects a prompt_sha256 that disagrees with its own prompt', () => {
    const record = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    record.requests[0].prompt_sha256 = 'tampered'
    expect(() => validatePreparedBatch(record)).toThrow(/prompt_sha256/)
  })

  it('rejects a batch_hash that does not match the recomputed hash', () => {
    const record = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    record.batch_hash = 'tampered-hash'
    expect(() => validatePreparedBatch(record)).toThrow(/batch_hash/)
  })

  it('rejects a wrong layout_version', () => {
    const record = buildPreparedBatch({ laneMode: 'serial', requests: [baseRequest()] })
    record.layout_version = 1
    record.batch_hash = computeBatchHash(record)
    expect(() => validatePreparedBatch(record)).toThrow(/layout_version/)
  })

  it('collects every violation rather than stopping at the first', () => {
    const record = buildPreparedBatch({
      laneMode: 'parallel',
      requests: [baseRequest({ unit_id: 'dup' }), baseRequest({ unit_id: 'dup' })],
    })
    record.requests[0].prompt = ''
    try {
      validatePreparedBatch(record)
      throw new Error('expected validatePreparedBatch to throw')
    } catch (err) {
      expect(err.code).toBe('INVALID_PREPARED_BATCH')
      expect(err.violations.some((v) => /prompt/.test(v))).toBe(true)
      expect(err.violations.some((v) => /duplicated/.test(v))).toBe(true)
    }
  })
})
