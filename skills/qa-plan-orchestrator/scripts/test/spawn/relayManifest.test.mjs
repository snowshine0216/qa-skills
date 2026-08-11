import { describe, expect, it } from 'vitest'
import { relayManifestFields } from '../../lib/spawn/relayManifest.mjs'

const identity = Object.freeze({
  campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1,
})

describe('relayManifestFields', () => {
  it('publishes only a canonical resolved run with a complete identity', async () => {
    const result = await relayManifestFields(
      { runDir: '/run', relayIdentity: identity },
      { realpath: async path => `/canonical${path}`, environment: {} },
    )

    expect(result).toEqual({ qpo_run_dir: '/canonical/run', status: 'pending', identity })
  })

  it('does not publish a relay field set for an incomplete identity', async () => {
    const result = await relayManifestFields(
      { runDir: '/run', relayIdentity: { ...identity, attempt: 0 } },
      { realpath: async path => `/canonical${path}`, environment: {} },
    )

    expect(result).toEqual({})
  })
})
