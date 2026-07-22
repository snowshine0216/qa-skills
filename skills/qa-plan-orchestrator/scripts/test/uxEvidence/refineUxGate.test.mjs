import { describe, it, expect } from 'vitest'
import { runRefineUxGate } from '../../lib/uxEvidence/refineUxGate.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

const FID = 'BCIN-1'
const withMarker = { seed_figma_url: 'https://www.figma.com/design/x/Y', provisional: [{ kind: 'figma-pending' }] }
const noFigmaDiff = { prevManifest: { hashes: {} }, currManifest: { hashes: { [`context/jira_issue_${FID}.md`]: 'h' } } }

// deps that make the probe leg deterministic (no real browser / dispatch)
const baseDeps = {
  probeFn: async () => ({ probe: null, failure: 'browser: no browser connected' }),
  metadataStillProvisionalFn: async () => true,
}

describe('runRefineUxGate', () => {
  it('AC-2: skips (proceed, no probe) when there is no figma-pending marker', async () => {
    let probed = false
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: { seed_figma_url: 'u' }, run: {}, ...noFigmaDiff },
      { ...baseDeps, probeFn: async () => { probed = true; return { probe: null, failure: 'x' } } },
    )
    expect(res).toEqual({ action: 'proceed', captureArrived: false })
    expect(probed).toBe(false)
  })

  it('arrival-before-probe: recognizer arrival → proceed(captureArrived), probe never called', async () => {
    let probed = false
    const res = await runRefineUxGate(
      {
        featureId: FID, runDir: '/x', task: withMarker, run: {},
        prevManifest: { hashes: {} },
        currManifest: { hashes: { [`context/figma_capture_late_${FID}.md`]: 'h1' } },
      },
      { ...baseDeps, probeFn: async () => { probed = true; return { probe: null, failure: 'x' } } },
    )
    expect(res).toEqual({ action: 'proceed', captureArrived: true })
    expect(probed).toBe(false)
  })

  it('AC-6: no arrival + probe unreachable + no flag → halt(exit-3 text)', async () => {
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      { ...baseDeps, decideFn: () => ({ action: 'halt', marker: 'HALT_UX_PREFLIGHT' }), allowProvisional: false },
    )
    expect(res.action).toBe('halt')
    expect(res.captureArrived).toBe(false)
    expect(res.haltText).toContain('HALT_UX_PREFLIGHT')
    expect(res.haltText).toContain('PHASE: refine')
    expect(res.haltText).toContain('EXPECTED_CAPTURE')
  })

  it('AC-7: no arrival + provisional flag → proceed, marker retained (captureArrived false)', async () => {
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      { ...baseDeps, decideFn: () => ({ action: 'provisional', marker: null }), allowProvisional: true },
    )
    expect(res).toEqual({ action: 'proceed', captureArrived: false })
  })

  it('AC-5: pass → re-dispatch propagates OrchestratorSpawnSignal (SPAWN_MANIFEST)', async () => {
    await expect(runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      {
        ...baseDeps,
        decideFn: () => ({ action: 'pass', marker: null }),
        dispatchRecapture: async () => { throw new OrchestratorSpawnSignal('/x/.orch-refine-figma-manifest.json') },
      },
    )).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('AC-5: pass → capture that leaves the sentinel present → halt (capture-failed), never a proceed', async () => {
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      {
        ...baseDeps,
        decideFn: () => ({ action: 'pass', marker: null }),
        dispatchRecapture: async () => {}, // returns (non-orchestrator bridge) without a real capture
        metadataStillProvisionalFn: async () => true, // still provisional after dispatch
      },
    )
    expect(res.action).toBe('halt')
    expect(res.captureArrived).toBe(false)
    expect(res.haltText).toContain('capture-failed')
  })

  it('AC-5: pass → capture that removes the sentinel → proceed(captureArrived)', async () => {
    let call = 0
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      {
        ...baseDeps,
        decideFn: () => ({ action: 'pass', marker: null }),
        dispatchRecapture: async () => {},
        metadataStillProvisionalFn: async () => (call++ === 0), // true for recognizer, false after dispatch
      },
    )
    expect(res).toEqual({ action: 'proceed', captureArrived: true })
  })

  // ADR 0026 widened the probe contract from (figmaUrl, runDir) to
  // (figmaUrl, runDir, featureId, opts). featureId is what names the probe artifact, so
  // dropping it here would make production compute ux_access_probe_undefined.json — every
  // refine round dispatching a probe whose result is never consumed. A 0-arg stub cannot
  // catch that, so pin the real call shape.
  it('threads the full probeUxAccess signature (figmaUrl, runDir, featureId, { phaseId })', async () => {
    let args
    await runRefineUxGate(
      { featureId: FID, runDir: '/rd', task: withMarker, run: {}, ...noFigmaDiff },
      { ...baseDeps, probeFn: async (...a) => { args = a; return { probe: null, failure: 'browser: x' } } },
    )
    expect(args[0]).toBe(withMarker.seed_figma_url)
    expect(args[1]).toBe('/rd')
    expect(args[2]).toBe(FID)
    expect(args[3]).toMatchObject({ phaseId: 'refine' })
  })
})
