import { describe, expect, it } from 'vitest'
import { snapshotDigest } from '../../lib/refresh/digest.mjs'

describe('snapshotDigest', () => {
  it('is a stable sha256 over sorted active keys and search receipt fields', () => {
    const receipt = { retrievedAt: '2026-09-07T12:00:00.000Z', itemCount: 8 }
    const left = snapshotDigest({ activeKeys: ['BCIN-S001', 'BCFR-S001'], searchReceipt: receipt })
    const right = snapshotDigest({ activeKeys: ['BCFR-S001', 'BCIN-S001'], searchReceipt: receipt })
    expect(left).toBe(right)
    expect(left).toMatch(/^[a-f0-9]{64}$/)
    expect(snapshotDigest({
      activeKeys: ['BCFR-S001', 'BCIN-S001'],
      searchReceipt: { retrievedAt: '2026-09-07T12:00:01.000Z', itemCount: 8 },
    })).not.toBe(left)
  })
})
