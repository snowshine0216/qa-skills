// Characterization tests for the spine load-or-dispatch-or-reuse leaf
// extracted out of runPhase2_5.mjs (batch-6). The LOAD-BEARING test is the
// last one: it pins that runSingleAgent's OrchestratorSpawnSignal throw
// propagates OUT of resolveOrDispatchSpine unchanged (same class, same
// manifestPath) — the exact class of bug this project has been bitten by
// before (a moved/added try/catch silently swallowing a control-flow throw).
// See the batch-6 report for the mutation-test proof. Also see
// scripts/test/runPhase2_5.smoke.test.mjs's "fresh: no coverage_spine.json ->
// dispatches qa-spine-resolver via SPAWN_MANIFEST" subprocess test, which
// pins the SAME behavior at the runPhase2_5 entrypoint and is unchanged by
// this extraction.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveOrDispatchSpine } from '../../lib/spine/resolveOrDispatchSpine.mjs'
import { readCurrentSiblingManifestState } from '../../lib/spine/siblingSpineGate.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

const DECISION = { feature_type: 'enhancement', capability_applicability: 'not-applicable', legacy_reference: null }

let dirs = []
let savedEnv
afterEach(() => {
  if (savedEnv) process.env = savedEnv
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function tempDir(prefix) {
  const d = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(d)
  return d
}

async function baseArgs(featureId, runDir) {
  const repoRoot = tempDir('resolve-spine-repo-')
  const manifestState = await readCurrentSiblingManifestState({ featureId, runDir, repoRoot })
  return {
    spinePath: join(runDir, 'coverage_spine.json'),
    featureId,
    runDir,
    decision: DECISION,
    capabilityMatrixPaths: [],
    capabilitySlug: null,
    manifestState,
    env: process.env,
  }
}

describe('resolveOrDispatchSpine', () => {
  it('a malformed existing coverage_spine.json throws PHASE_2_5_MALFORMED_SPINE naming the path', async () => {
    const featureId = 'TEST-RESOLVE-SPINE-2'
    const runDir = tempDir('resolve-spine-run-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'coverage_spine.json'), '{ not valid json')
    const args = await baseArgs(featureId, runDir)
    await expect(resolveOrDispatchSpine(args)).rejects.toThrow(/PHASE_2_5_MALFORMED_SPINE: .*coverage_spine\.json/)
  })

  it('a pre-002 (no spine_contract_version) existing spine with no sibling manifest is grandfathered through unchanged', async () => {
    const featureId = 'TEST-RESOLVE-SPINE-3'
    const runDir = tempDir('resolve-spine-run-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const existingSpine = { feature_key: featureId, dimensions: [] }
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify(existingSpine))
    const args = await baseArgs(featureId, runDir)
    const result = await resolveOrDispatchSpine(args)
    expect(result).toEqual(existingSpine)
  })

  it('SIGNAL PROPAGATION: no existing spine + SPAWN_BRIDGE=orchestrator throws OrchestratorSpawnSignal unmodified', async () => {
    savedEnv = { ...process.env }
    process.env.SPAWN_BRIDGE = 'orchestrator'
    const featureId = 'TEST-RESOLVE-SPINE-4'
    const runDir = tempDir('resolve-spine-run-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const args = await baseArgs(featureId, runDir)
    let caught = null
    try {
      await resolveOrDispatchSpine(args)
    } catch (err) {
      caught = err
    }
    expect(caught).not.toBeNull()
    expect(caught).toBeInstanceOf(OrchestratorSpawnSignal)
    expect(caught.manifestPath).toContain(`spine-${featureId}-manifest.json`)
    expect(caught.message).toMatch(/^SPAWN_MANIFEST: /)
  })

  it('fresh dispatch includes recorded collapse rejects in the resolver request', async () => {
    savedEnv = { ...process.env }
    process.env.SPAWN_BRIDGE = 'orchestrator'
    const featureId = 'BCIN-8194'
    const runDir = tempDir('resolve-spine-run-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const args = {
      ...await baseArgs(featureId, runDir),
      collapseDecisions: {
        'subscription-delivery-type-selector-options:unaffected-sibling-delivery-option': {
          verdict: 'reject', rationale: null, evidence_refs: [],
          decided_by: 'xuyin', decided_at: '2026-07-31T06:18:47.543Z',
        },
      },
    }
    let caught = null
    try {
      await resolveOrDispatchSpine(args)
    } catch (err) {
      caught = err
    }
    const manifest = JSON.parse(readFileSync(caught.manifestPath, 'utf8'))
    const task = manifest.requests[0].dispatch.args.task
    expect(task).toContain('subscription-delivery-type-selector-options:unaffected-sibling-delivery-option = reject')
    expect(task).toContain('no rationale supplied')
  })
})
