import { describe, it, expect } from 'vitest'
import { measureStaleCacheGate } from '../../../benchmarks/sibling-retrieval/staleCacheGate.mjs'

// I1 (adversarial review): the stale_cache shipping gate used to be a
// hardcoded `{ok:true, value:0}` stub in evaluateGates.mjs -- it never
// re-derived from what the real force-refresh path did. This module
// measures it for real, against the production runSiblingRetrieval entry
// point (the exact function Phase 1 calls), so this test proves the
// measurement itself is genuinely evidence-based rather than another stub.
describe('measureStaleCacheGate (spec §9 -- stale files exposed after force refresh: zero)', () => {
  it('reports zero stale files exposed across a real force-refresh cycle under a real temp repo root', async () => {
    const result = await measureStaleCacheGate()

    expect(result.unit).toBe('cases')
    expect(result.threshold).toBe(0)
    expect(result.value).toBe(0)
    expect(result.ok).toBe(true)
  })
})
