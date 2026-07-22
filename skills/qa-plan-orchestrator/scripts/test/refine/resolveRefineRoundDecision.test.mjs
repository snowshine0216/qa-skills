// New coverage (batch-7, step 8) for lib/refine/resolveRefineRoundDecision.mjs
// — previously inlined in runRefine with no direct unit test (only end-to-end
// exercise via ../../cliMatrix.refine.test.mjs's exit-5 subprocess pin,
// ../../refine.runNoop.test.mjs's REFINE_NOOP subprocess smoke, and
// ../../refine.capabilityDiscoveryHalt.test.mjs's signal-propagation smoke —
// all unchanged and re-verified green after this extraction).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveRefineRoundDecision } from '../../lib/refine/resolveRefineRoundDecision.mjs'

const FEATURE_ID = 'BCIN-ROUNDDECISION1'

function fakeManifest(hashes = {}) {
  return async () => ({ hashes })
}

describe('resolveRefineRoundDecision', () => {
  let runDir, savedEnv
  afterEach(() => {
    if (savedEnv) { process.env = savedEnv; savedEnv = undefined }
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  it('an undecided feature (no declaration, no parity-map shard) returns a halt descriptor (exit 5), never calls process.exit itself', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-rounddecision-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    savedEnv = { ...process.env }
    process.env.FQPO_PARITY_MAP_DIR = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-empty-'))

    const result = await resolveRefineRoundDecision({
      featureId: FEATURE_ID, runDir,
      state: { task: { feature_id: FEATURE_ID }, run: {} },
      prevManifest: { hashes: {} },
      buildRefineEvidenceManifest: fakeManifest({}),
    })

    expect(result.halt).toBe(true)
    expect(result.exitCode).toBe(5)
    expect(result.haltText).toMatch(/HALT_ROUTING_UNCONFIRMED/)
  })

  it('a decided not-applicable feature with unchanged evidence hashes reports noop:true', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-rounddecision-noop-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    savedEnv = { ...process.env }
    const mapDir = mkdtempSync(join(tmpdir(), 'fqpo-parity-map-'))
    writeFileSync(join(mapDir, `${FEATURE_ID}.json`), JSON.stringify({
      schema_version: 1, feature_key: FEATURE_ID,
      entry: { feature_type: 'enhancement', capability_applicability: 'not-applicable' },
    }, null, 2))
    process.env.FQPO_PARITY_MAP_DIR = mapDir

    // Same hash set on both sides (prevManifest and postGateManifest, before the
    // lifecycle key is added — the lifecycle fingerprint for a stable
    // not-applicable/declared decision is itself stable across calls with the same
    // inputs, so an identical prevManifest already carrying that key is a genuine
    // no-op fixture, not a fabricated one).
    const decisionContextForFingerprint = { decision: { capability_applicability: 'not-applicable', feature_type: 'enhancement', legacy_reference: null, source: 'declared' }, pendingReview: null }
    const { buildCapabilityLifecycleFingerprint } = await import('../../lib/featureRouting/decisionContext.mjs')
    const lifecycleHash = await buildCapabilityLifecycleFingerprint({ decisionContext: decisionContextForFingerprint })

    const result = await resolveRefineRoundDecision({
      featureId: FEATURE_ID, runDir,
      state: { task: { feature_id: FEATURE_ID }, run: {} },
      prevManifest: { hashes: { 'capability:lifecycle': lifecycleHash } },
      buildRefineEvidenceManifest: fakeManifest({ 'capability:lifecycle': lifecycleHash }),
    })

    expect(result).toEqual({ halt: false, noop: true })
  })
})
