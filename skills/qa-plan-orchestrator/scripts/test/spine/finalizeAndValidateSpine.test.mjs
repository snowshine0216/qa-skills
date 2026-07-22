// Characterization tests for the finalize-and-validate leaf extracted out of
// runPhase2_5.mjs (batch-6): the merge -> sanitize -> expand -> provenance ->
// accounting -> stamp -> validate sequence (via finalizeSpineContract), plus
// phase2.5's own throw-vs-degrade policy layered on top of it. Fixture shapes
// mirror scripts/test/runPhase2_5.test.mjs's BASELINE_SPINE/AXIS_DISPOSITIONS
// (the same fixtures the full runPhase2_5 suite already exercises this logic
// through end-to-end); this file drives the extracted leaf directly.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finalizeAndValidateSpine } from '../../lib/spine/finalizeAndValidateSpine.mjs'

const AXIS_DISPOSITIONS = [
  { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
]

function baselineSpine(featureId) {
  return {
    feature_key: featureId,
    dimensions: [],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
    taxonomy_dispositions: AXIS_DISPOSITIONS,
    unconfirmed: [{ id: 'parity-gap', reason: 'no capability evidence for this fixture' }],
  }
}

const NOT_APPLICABLE_DECISION = { feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'not-applicable', decided: true }
const REQUIRED_DECISION = { feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required', decided: true }

let dirs = []
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })
function tempDir(prefix) {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}

function baseArgs(featureId, runDir, overrides = {}) {
  return {
    spine: baselineSpine(featureId),
    stanzas: [],
    featureId,
    runDir,
    decision: NOT_APPLICABLE_DECISION,
    mapEntry: null,
    capabilityMatrixPaths: [],
    env: process.env,
    decisionContext: { decision: NOT_APPLICABLE_DECISION, ok: true },
    pendingReview: null,
    freshAuthoring: true,
    degradeV2: false,
    spinePath: join(runDir, 'coverage_spine.json'),
    ...overrides,
  }
}

describe('finalizeAndValidateSpine', () => {
  it('a valid not-applicable, fully-disposed spine finalizes cleanly and stamps a contract version', async () => {
    const featureId = 'TEST-FINALIZE-1'
    const runDir = tempDir('finalize-spine-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const result = await finalizeAndValidateSpine(baseArgs(featureId, runDir))
    expect(result.feature_key).toBe(featureId)
    expect(result.spine_contract_version).toBeGreaterThanOrEqual(2)
  })

  it('a required decision with zero consumed capability evidence throws with error.code 6 and the required-consumption NEXT_ACTION', async () => {
    const featureId = 'TEST-FINALIZE-2'
    const runDir = tempDir('finalize-spine-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const args = baseArgs(featureId, runDir, {
      decision: REQUIRED_DECISION,
      decisionContext: { decision: REQUIRED_DECISION, ok: true },
    })
    let caught
    try {
      await finalizeAndValidateSpine(args)
    } catch (err) {
      caught = err
    }
    expect(caught).toBeTruthy()
    expect(caught.code).toBe(6)
    expect(caught.message).toMatch(/PHASE_2_5_INVALID_SPINE/)
    expect(caught.message).toMatch(/NEXT_ACTION: clear the halt by re-declaring capability_applicability=not-applicable/)
  })

  it('degradeV2=true downgrades a finalized re-entry\'s v2-only errors to warnings instead of throwing', async () => {
    const featureId = 'TEST-FINALIZE-3'
    const runDir = tempDir('finalize-spine-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    // A v2-stamped spine missing taxonomy_dispositions triggers a v2-only
    // completeness error (an UNSTAMPED spine is grandfathered and skips v2
    // checks entirely) — degradable on a finalized re-entry per phase2.5's
    // own policy, never on fresh authoring.
    const spine = { ...baselineSpine(featureId), spine_contract_version: 2, taxonomy_dispositions: undefined }
    const warnings = []
    const consoleWarn = console.warn
    console.warn = (msg) => warnings.push(msg)
    try {
      const result = await finalizeAndValidateSpine(baseArgs(featureId, runDir, { spine, freshAuthoring: false, degradeV2: true }))
      expect(result.feature_key).toBe(featureId)
      expect(warnings.some((w) => w.includes('V2_ERRORS_DEGRADED'))).toBe(true)
    } finally {
      console.warn = consoleWarn
    }
  })

  it('the SAME v2-only gap on FRESH authoring (degradeV2=false) hard-fails instead of degrading', async () => {
    const featureId = 'TEST-FINALIZE-4'
    const runDir = tempDir('finalize-spine-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const spine = { ...baselineSpine(featureId), spine_contract_version: 2, taxonomy_dispositions: undefined }
    await expect(finalizeAndValidateSpine(baseArgs(featureId, runDir, { spine, freshAuthoring: true, degradeV2: false })))
      .rejects.toThrow(/PHASE_2_5_INVALID_SPINE/)
  })
})
