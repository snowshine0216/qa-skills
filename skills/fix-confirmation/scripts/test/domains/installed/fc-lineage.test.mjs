import { test, expect } from 'vitest'
import { installation } from './fixtures/installation.mjs'
import { fcChain } from './fixtures/fc-chain.mjs'
import { retain } from './fixtures/retain.mjs'

//11node-dispatch20s bounds plus5s setup headroom.
test('installed fresh processes retain exact review correction negative history and three same-work attempts', () => {
  const f = installation()
  try {
    const chain = fcChain(f)
    expect(chain.first).toMatchObject({ verdict: 'confirmed', review: { state: 'pending' }, save: { verified: true } })
    expect(chain.corrected).toMatchObject({ verdict: 'failed', review: { state: 'pending' }, verifiedConfirmation: false })
    expect(chain.historical).toMatchObject({ digest: chain.initial.digest, verdict: 'confirmed', review: { state: 'accepted' } })
    expect(chain.negative).toMatchObject({ verdict: 'failed', review: { state: 'accepted' }, verifiedConfirmation: false })
    expect(chain.interrupted.lifecycle).toBe('interrupted')
    expect(chain.resumed).toMatchObject({ workId: chain.first.workId, verdict: 'confirmed', review: { state: 'pending' }, attemptCount: 3 })
    expect(chain.replay).toMatchObject({ workId: chain.first.workId, attemptCount: 3, save: { replay: true } })
    expect(chain.current.snapshot.trackedFixes).toHaveLength(2)
    expect(chain.current.reviewHistory[0].staleForCurrent).toBe(true)
    retain('fc-lineage', f, chain)
  } finally { f.cleanup() }
}, 225000)
