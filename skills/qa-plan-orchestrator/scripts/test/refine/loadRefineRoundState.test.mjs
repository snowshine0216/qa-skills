// New coverage (batch-7, step 8) for lib/refine/loadRefineRoundState.mjs —
// previously inlined in runRefine with no direct unit test (only end-to-end
// exercise via ../../refine.runSmoke.test.mjs's "UX gate smoke" subprocess
// suites and ../../refine.uxGateStaleManifest.test.mjs's in-process test,
// both unchanged and re-verified green after this extraction).
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRefineRoundState } from '../../lib/refine/loadRefineRoundState.mjs'

const FEATURE_ID = 'BCIN-ROUNDSTATE1'

function fakeManifest(hashes = {}) {
  return async () => ({ hashes })
}

describe('loadRefineRoundState', () => {
  let runDir
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('no figma-pending marker: never halts, proceeds with captureArrived false', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-roundstate-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')

    const result = await loadRefineRoundState({
      featureId: FEATURE_ID, runDir, manifestPath,
      buildRefineEvidenceManifest: fakeManifest({ 'context/a.md': 'h' }),
    })

    expect(result.halt).toBe(false)
    expect(result.captureArrived).toBe(false)
    expect(result.state.task.feature_id).toBe(FEATURE_ID)
    expect(result.prevManifest).toEqual({ hashes: {} }) // no prior manifest on disk
  })

  it('figma-pending marker present + probe unreachable + no flag: returns a halt descriptor (exit 3), never calls process.exit itself', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-roundstate-halt-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: FEATURE_ID,
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }, null, 2))
    // ADR 0026: probeUxAccess reads the artifact its subagent is contracted to write —
    // seeding an unreachable result offline drives the halt branch without a real browser
    // (mirrors ../../refine.runSmoke.test.mjs's seedUnreachableProbe helper).
    writeFileSync(join(runDir, `ux_access_probe_${FEATURE_ID}.json`), JSON.stringify({
      tier: 'browser', reached: false, failure: 'no browser connected and no window opened',
    }))
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')

    const result = await loadRefineRoundState({
      featureId: FEATURE_ID, runDir, manifestPath,
      buildRefineEvidenceManifest: fakeManifest({}),
    })

    expect(result.halt).toBe(true)
    expect(result.exitCode).toBe(3)
    expect(result.haltText).toMatch(/HALT_UX_PREFLIGHT/)
  })

  it('prevManifest reflects an existing on-disk manifest', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-roundstate-prev-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FEATURE_ID }, null, 2))
    const manifestPath = join(runDir, 'refine_evidence_manifest.json')
    writeFileSync(manifestPath, JSON.stringify({ hashes: { 'context/a.md': 'prev-hash' } }))

    const result = await loadRefineRoundState({
      featureId: FEATURE_ID, runDir, manifestPath,
      buildRefineEvidenceManifest: fakeManifest({ 'context/a.md': 'curr-hash' }),
    })

    expect(result.prevManifest).toEqual({ hashes: { 'context/a.md': 'prev-hash' } })
  })
})
