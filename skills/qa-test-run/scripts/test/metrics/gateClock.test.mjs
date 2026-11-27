// gateWallSecondsOf: the wall seconds the run spent waiting on the owner, from trace.jsonl records.
import { describe, expect, it } from 'vitest'
import { gateWallSecondsOf } from '../../lib/metrics/gateClock.mjs'

const rec = (stage, lifecycle, ts) => ({ kind: 'stage', stage, lifecycle, ts })

describe('gateWallSecondsOf', () => {
  it('sums two closed owner-wait windows', () => {
    const records = [
      rec('owner-wait', 'open', '2026-11-26T10:00:00.000Z'),
      rec('owner-wait', 'close', '2026-11-26T10:02:00.000Z'),
      rec('owner-wait', 'open', '2026-11-26T11:00:00.000Z'),
      rec('owner-wait', 'close', '2026-11-26T11:00:30.000Z'),
    ]
    expect(gateWallSecondsOf(records)).toBe(150)
  })

  it('counts an open (unclosed) owner wait as 0', () => {
    const records = [
      rec('owner-wait', 'open', '2026-11-26T10:00:00.000Z'),
      rec('owner-wait', 'close', '2026-11-26T10:01:00.000Z'),
      rec('owner-wait', 'open', '2026-11-26T12:00:00.000Z'),
    ]
    expect(gateWallSecondsOf(records)).toBe(60)
  })

  it('ignores stages that are not the gate', () => {
    const records = [rec('model-run', 'open', '2026-11-26T10:00:00.000Z'), rec('model-run', 'close', '2026-11-26T10:09:00.000Z')]
    expect(gateWallSecondsOf(records)).toBe(0)
  })

  it('is 0 with no records', () => {
    expect(gateWallSecondsOf([])).toBe(0)
  })

  it('does not change the records it reads', () => {
    const records = Object.freeze([Object.freeze(rec('owner-wait', 'open', '2026-11-26T10:00:00.000Z'))])
    expect(gateWallSecondsOf(records)).toBe(0)
  })
})
