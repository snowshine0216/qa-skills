// Mirrored leaf test for scripts/lib/final/refineEvidenceManifest.mjs.
// buildRefineEvidenceManifest already has deep existing coverage (7 test
// files reference it, via the runPhase.mjs facade). capabilityLifecycleHashes
// had none anywhere — this covers its documented graceful-degradation
// contract: "if [the decision context] somehow does not [resolve]... the key
// is omitted and the next refine simply treats the lifecycle as changed — a
// false 'do work', never a false no-op."
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { capabilityLifecycleHashes } from '../../lib/final/refineEvidenceManifest.mjs'

describe('capabilityLifecycleHashes', () => {
  let previousParityMapDir
  let dir
  afterEach(() => {
    if (previousParityMapDir === undefined) delete process.env.FQPO_PARITY_MAP_DIR
    else process.env.FQPO_PARITY_MAP_DIR = previousParityMapDir
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  function sandboxParityMapDir() {
    dir = mkdtempSync(join(tmpdir(), 'parity-map-'))
    previousParityMapDir = process.env.FQPO_PARITY_MAP_DIR
    // An empty, isolated map dir — an undecided task must degrade to {}
    // regardless of what the real repo's references/parity-map/ contains.
    process.env.FQPO_PARITY_MAP_DIR = dir
  }

  it('returns {} (never throws) when the task has no decided feature-type/capability-applicability answer', async () => {
    sandboxParityMapDir()

    const result = await capabilityLifecycleHashes('BCIN-UNDECIDED-1', {})

    expect(result).toEqual({})
  })

  it('omits the key entirely (does not set it to null/undefined) rather than crashing on an undecided task', async () => {
    sandboxParityMapDir()

    const result = await capabilityLifecycleHashes('BCIN-UNDECIDED-2', { type_unconfirmed: true })

    expect('capability:lifecycle' in result).toBe(false)
  })
})
