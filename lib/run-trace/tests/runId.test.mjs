// Run-ID formatting is PURE and deterministic. The string is a human-readable
// LABEL, not the uniqueness authority — mkdir({recursive:false}) is (see
// runRegistry.test.mjs). These tests pin that the label is stable and that it
// demonstrably COLLIDES on the two real-world pairs that share both run_key and
// started_at, so nothing downstream is tempted to trust it for uniqueness.
import { describe, it, expect } from 'vitest'
import {
  compactTimestamp,
  shortRunKey,
  formatRunId,
  withRevision,
  parseRunId,
} from '../runId.mjs'

describe('compactTimestamp', () => {
  it('compacts a millisecond ISO timestamp to YYYYMMDDTHHMMSSZ', () => {
    expect(compactTimestamp('2026-07-24T08:46:16.281Z')).toBe('20260724T084616Z')
  })

  it('compacts a second-precision ISO timestamp identically', () => {
    expect(compactTimestamp('2026-05-08T07:36:05Z')).toBe('20260508T073605Z')
  })

  it('normalizes a non-UTC offset to UTC', () => {
    expect(compactTimestamp('2026-07-24T16:46:16.281+08:00')).toBe('20260724T084616Z')
  })

  it('rejects an unparseable timestamp rather than emitting NaN into a directory name', () => {
    expect(() => compactTimestamp('not-a-date')).toThrow(/started_at/)
    expect(() => compactTimestamp('')).toThrow(/started_at/)
    expect(() => compactTimestamp(null)).toThrow(/started_at/)
  })
})

describe('shortRunKey', () => {
  it('takes the first 8 characters of a UUID run_key', () => {
    expect(shortRunKey('bd9fc994-d048-4602-9910-4ff36c64d078')).toBe('bd9fc994')
  })

  it('lowercases and strips characters that are unsafe in a directory name', () => {
    expect(shortRunKey('AB/CD:EF*GH12345')).toBe('abcdefgh')
  })

  it('keeps a short key whole rather than padding it', () => {
    expect(shortRunKey('abc')).toBe('abc')
  })

  it('rejects a key with no usable characters', () => {
    expect(() => shortRunKey('///')).toThrow(/run_key/)
    expect(() => shortRunKey('')).toThrow(/run_key/)
  })
})

describe('formatRunId', () => {
  it('joins the compact timestamp and the short run key', () => {
    expect(formatRunId('2026-07-24T08:46:16.281Z', 'bd9fc994-d048-4602-9910-4ff36c64d078'))
      .toBe('20260724T084616Z-bd9fc994')
  })

  it('COLLIDES on BCED-4819 vs BCED-4819-pre-rerun-backup (same run_key AND same started_at)', () => {
    const key = '29ec4c98-4547-4108-b081-d0554aa5b86f'
    const started = '2026-05-26T04:45:05.112Z'
    expect(formatRunId(started, key)).toBe(formatRunId(started, key))
    expect(formatRunId(started, key)).toBe('20260526T044505Z-29ec4c98')
  })

  it('COLLIDES on BCIN-8337 vs BCIN-8337.legacy-20260712-r1 for the same reason', () => {
    const key = '52d8abcd-c3c1-4fe1-a0b0-be28a10b703d'
    const started = '2026-07-12T02:46:42.760Z'
    expect(formatRunId(started, key)).toBe('20260712T024642Z-52d8abcd')
  })
})

describe('withRevision', () => {
  it('leaves revision 1 unsuffixed', () => {
    expect(withRevision('20260724T084616Z-bd9fc994', 1)).toBe('20260724T084616Z-bd9fc994')
  })

  it('suffixes -r2, -r3 for later revisions', () => {
    expect(withRevision('20260724T084616Z-bd9fc994', 2)).toBe('20260724T084616Z-bd9fc994-r2')
    expect(withRevision('20260724T084616Z-bd9fc994', 3)).toBe('20260724T084616Z-bd9fc994-r3')
  })

  it('rejects a non-positive-integer revision', () => {
    expect(() => withRevision('x', 0)).toThrow(/revision/)
    expect(() => withRevision('x', 1.5)).toThrow(/revision/)
  })
})

describe('parseRunId', () => {
  it('round-trips a minted id', () => {
    expect(parseRunId('20260724T084616Z-bd9fc994')).toEqual({
      base: '20260724T084616Z-bd9fc994',
      startedAtCompact: '20260724T084616Z',
      runKeyPrefix: 'bd9fc994',
      revision: 1,
    })
  })

  it('round-trips a revisioned id', () => {
    expect(parseRunId('20260526T044505Z-29ec4c98-r2')).toEqual({
      base: '20260526T044505Z-29ec4c98',
      startedAtCompact: '20260526T044505Z',
      runKeyPrefix: '29ec4c98',
      revision: 2,
    })
  })

  it('returns null for a legacy directory name that is not a run id', () => {
    expect(parseRunId('BCIN-8337.legacy-20260712-r1')).toBeNull()
    expect(parseRunId('legacy-fix')).toBeNull()
    expect(parseRunId('')).toBeNull()
    expect(parseRunId(null)).toBeNull()
  })
})

describe('purity', () => {
  it('is deterministic across repeated calls', () => {
    const a = formatRunId('2026-07-24T08:46:16.281Z', 'bd9fc994-d048')
    const b = formatRunId('2026-07-24T08:46:16.281Z', 'bd9fc994-d048')
    expect(a).toBe(b)
  })
})
