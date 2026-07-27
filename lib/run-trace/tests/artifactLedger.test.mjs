import { describe, it, expect } from 'vitest'
import { buildIoRecord, buildStageRecord } from '../events.mjs'
import { buildArtifactLedger } from '../artifactLedger.mjs'

const T0 = '2026-07-24T08:46:16.000Z'
const T1 = '2026-07-24T09:46:16.000Z'

const io = (overrides) => buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, ...overrides })

describe('buildArtifactLedger', () => {
  it('emits one entry per path, sorted by path', () => {
    const records = [
      io({ direction: 'out', path: '/runs/x/b.md', declared: true, present: true, bytes: 10 }),
      io({ direction: 'out', path: '/runs/x/a.md', declared: true, present: true, bytes: 20 }),
    ]

    expect(buildArtifactLedger({ traceRecords: records }).map((entry) => entry.path))
      .toEqual(['/runs/x/a.md', '/runs/x/b.md'])
  })

  it('carries paths and hashes, never bodies', () => {
    const records = [io({
      direction: 'out', path: '/runs/x/a.md', declared: true, present: true, bytes: 42, sha256: 'abc123',
    })]
    const [entry] = buildArtifactLedger({ traceRecords: records })

    expect(entry).toMatchObject({ path: '/runs/x/a.md', bytes: 42, sha256: 'abc123', present: true, declared: true })
    expect(JSON.stringify(entry)).not.toMatch(/content|body|text/)
  })

  // `bytes: 0` is a real empty file; `bytes: null` is "nobody looked". The
  // ledger must not let the later of the two erase the earlier fact.
  it('keeps the newest row that actually measured, and does not let a null erase a measurement', () => {
    const records = [
      io({ direction: 'out', path: '/a', declared: true, present: true, bytes: 42, sha256: 'aa' }),
      io({ direction: 'in', path: '/a', declared: true, present: false, timestamp: T1 }),
    ]
    const [entry] = buildArtifactLedger({ traceRecords: records })

    expect(entry).toMatchObject({ present: false, bytes: 42, sha256: 'aa' })
  })

  it('preserves a real zero-byte measurement', () => {
    const records = [io({ direction: 'out', path: '/a', declared: true, present: true, bytes: 0 })]

    expect(buildArtifactLedger({ traceRecords: records })[0].bytes).toBe(0)
  })

  it('records every stage that touched the path, deduplicated and ordered', () => {
    const records = [
      io({ direction: 'out', path: '/a', declared: true, present: true }),
      io({ stage: 'phase3', direction: 'in', path: '/a', declared: true, present: true, timestamp: T1 }),
      io({ stage: 'phase3', direction: 'in', path: '/a', declared: true, present: true, timestamp: T1 }),
    ]
    const [entry] = buildArtifactLedger({ traceRecords: records })

    expect(entry.touched_by).toEqual([
      { key: 'phase0::1', direction: 'out', ts: T0 },
      { key: 'phase3::1', direction: 'in', ts: T1 },
    ])
    expect(entry.directions).toEqual(['in', 'out'])
  })

  it('flags a declared output that never landed, which is the ledger row worth reading first', () => {
    const records = [
      io({ direction: 'out', path: '/missing.md', declared: true, present: false }),
      io({ direction: 'out', path: '/there.md', declared: true, present: true, bytes: 1 }),
    ]
    const missing = buildArtifactLedger({ traceRecords: records }).filter((entry) => entry.missing)

    expect(missing.map((entry) => entry.path)).toEqual(['/missing.md'])
  })

  it('does not flag an undeclared or input-only absence as missing', () => {
    const records = [
      io({ direction: 'out', path: '/a', declared: false, present: false }),
      io({ direction: 'in', path: '/b', declared: true, present: false }),
    ]

    expect(buildArtifactLedger({ traceRecords: records }).filter((entry) => entry.missing)).toEqual([])
  })

  it('ignores non-io records and junk', () => {
    const records = [buildStageRecord({ stage: 'phase0', attempt: 1, timestamp: T0, lifecycle: 'open' }), null, 4]

    expect(buildArtifactLedger({ traceRecords: records })).toEqual([])
    expect(buildArtifactLedger()).toEqual([])
  })
})
