// Regression guard for the isolation escape documented in
// test-setup/parity-map-isolation.mjs: that setup file is what keeps tests off the
// COMMITTED shards, but it only takes effect if the active vitest config actually
// loads it. The root config did; the per-skill configs did not, so running
// `npx vitest run` from skills/qa-plan-orchestrator/ resolved the shard dir to the
// committed directory and phase-2.5 subprocess tests wrote real shards into it
// (BCIN-P25-1/2/3 observed 2026-07-17, alongside operator-authored BCIN-8194.json).
//
// This asserts the invariant rather than the wiring, so it fails under ANY config
// that forgets the setup file — and it fails BEFORE a run can mutate the committed
// dir, rather than detecting the damage afterwards.
import { describe, it, expect } from 'vitest'
import { resolveParityMapDir } from '../../lib/capability/parityMapStore.mjs'

describe('parity-map isolation guard', () => {
  // resolveParityMapDir falls back to the committed dir when FQPO_PARITY_MAP_DIR is
  // unset, so an empty env yields exactly the path no test may ever write to.
  const committedDir = resolveParityMapDir({})

  it('sets FQPO_PARITY_MAP_DIR, so subprocess tests inherit an isolated dir', () => {
    expect(process.env.FQPO_PARITY_MAP_DIR).toBeTruthy()
  })

  it('never resolves to the committed shard dir', () => {
    expect(resolveParityMapDir(process.env)).not.toBe(committedDir)
  })
})
