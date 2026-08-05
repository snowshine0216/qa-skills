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

  it('attributes the current declared output state to the attempt that observed it', () => {
    const records = [
      io({ direction: 'out', path: '/a', declared: true, present: true }),
      io({ stage: 'phase3', direction: 'in', path: '/a', declared: false, present: false, timestamp: T1 }),
      io({ attempt: 2, direction: 'out', path: '/a', declared: true, present: false, timestamp: T1 }),
    ]

    expect(buildArtifactLedger({ traceRecords: records })[0].state_key).toBe('phase0::2')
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

  it('preserves a relocation across a later repeated missing declaration', () => {
    const relocatedTo = '/run/context/review_delta_FEAT_phase5a_r1.md.rejected-20260804_160841Z'
    const records = [
      io({ direction: 'out', path: '/run/context/review_delta_FEAT_phase5a_r1.md', declared: true, present: false }),
      io({
        direction: 'out', path: '/run/context/review_delta_FEAT_phase5a_r1.md', declared: true,
        present: false, relocatedTo,
      }),
      io({ direction: 'out', path: '/run/context/review_delta_FEAT_phase5a_r1.md', declared: true, present: false }),
      io({ direction: 'out', path: relocatedTo, declared: true, present: true, bytes: 12 }),
    ]

    const [source, destination] = buildArtifactLedger({ traceRecords: records })
    expect(source).toMatchObject({ relocated_to: relocatedTo, present: false, missing: false })
    expect(destination).toMatchObject({ path: relocatedTo, present: true, declared: true, missing: false })
  })

  it('lets a later present recreation supersede a preserved relocation', () => {
    const path = '/run/context/review_delta_FEAT_phase5a_r1.md'
    const records = [
      io({ direction: 'out', path, declared: true, present: false, relocatedTo: `${path}.rejected-ts` }),
      io({ direction: 'out', path, declared: true, present: true, bytes: 7, timestamp: T1 }),
    ]

    expect(buildArtifactLedger({ traceRecords: records })[0]).toMatchObject({
      path, present: true, relocated_to: null, missing: false,
    })
  })

  it('does not carry a relocation into a later attempt that loses the canonical output', () => {
    const path = '/run/context/review_delta_FEAT_phase5a_r1.md'
    const relocatedTo = `${path}.rejected-ts`
    const records = [
      io({ direction: 'out', path, declared: true, present: false, relocatedTo }),
      io({ direction: 'out', path: relocatedTo, declared: false, present: true }),
      io({ stage: 'phase0', attempt: 2, direction: 'out', path, declared: true, present: false }),
    ]

    expect(buildArtifactLedger({ traceRecords: records }).find((row) => row.path === path)).toMatchObject({
      path, present: false, relocated_to: null, relocation_present: false, missing: true,
    })
  })

  it('does not let a dangling relocation destination suppress a missing output', () => {
    const path = '/run/context/review_delta_FEAT_phase5a_r1.md'
    const records = [
      io({ direction: 'out', path, declared: true, present: false, relocatedTo: `${path}.rejected-ts` }),
    ]

    expect(buildArtifactLedger({ traceRecords: records })[0]).toMatchObject({
      path, present: false, relocation_present: false, missing: true,
    })
  })

  it('does not let a destination observed only in another attempt validate the relocation', () => {
    const path = '/run/a.md'
    const destination = '/run/a.md.rejected'
    const records = [
      io({ direction: 'out', path, declared: true, present: false, relocatedTo: destination }),
      io({ attempt: 2, direction: 'out', path: destination, declared: false, present: true }),
    ]

    expect(buildArtifactLedger({ traceRecords: records }).find((row) => row.path === path))
      .toMatchObject({ relocation_present: false, missing: true })
  })

  it('keeps valid output relocation lineage across a later missing input touch', () => {
    const path = '/run/a.md'
    const destination = '/run/a.md.rejected'
    const records = [
      io({ direction: 'out', path, declared: true, present: false, relocatedTo: destination }),
      io({ direction: 'out', path: destination, declared: false, present: true }),
      io({ stage: 'phase3', direction: 'in', path, declared: false, present: false }),
    ]

    expect(buildArtifactLedger({ traceRecords: records }).find((row) => row.path === path))
      .toMatchObject({ relocated_to: destination, relocation_present: true, missing: false })
  })

  it('resolves a same-attempt relocation chain to its present terminal destination', () => {
    const records = [
      io({ direction: 'out', path: '/run/a', declared: true, present: false, relocatedTo: '/run/b' }),
      io({ direction: 'out', path: '/run/b', declared: false, present: false, relocatedTo: '/run/c' }),
      io({ direction: 'out', path: '/run/c', declared: false, present: true }),
    ]

    expect(buildArtifactLedger({ traceRecords: records }).find((row) => row.path === '/run/a'))
      .toMatchObject({ relocation_present: true, missing: false })
  })

  it('ignores non-io records and junk', () => {
    const records = [buildStageRecord({ stage: 'phase0', attempt: 1, timestamp: T0, lifecycle: 'open' }), null, 4]

    expect(buildArtifactLedger({ traceRecords: records })).toEqual([])
    expect(buildArtifactLedger()).toEqual([])
  })
})
