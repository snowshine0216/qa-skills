// Characterization tests for the capability-evidence-preparation leaf
// extracted out of runPhase2_5.mjs (batch-6). The LOAD-BEARING test is the
// last one: it pins that dispatchCapabilityDraftResolver's runSingleAgent
// OrchestratorSpawnSignal throw propagates OUT unchanged — the exact class
// of bug this project has been bitten by before (a moved/added try/catch
// silently swallowing a control-flow throw). See the batch-6 report for the
// mutation-test proof.
//
// The "not required" pass-through is otherwise the well-trodden path (every
// runPhase2_5.test.mjs fixture that declares capability_applicability:
// not-applicable exercises it); this file adds the ONE case that had zero
// prior coverage anywhere in this directory (grepped): the capability
// draft-resolver dispatch itself.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareCapabilityEvidence, dispatchCapabilityDraftResolver } from '../../lib/capability/prepareCapabilityEvidence.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'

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

describe('prepareCapabilityEvidence', () => {
  it('capability_applicability !== "required" is a pure pass-through of decisionContext, no I/O', async () => {
    const decisionContext = {
      decision: { feature_type: 'enhancement', capability_applicability: 'not-applicable', legacy_reference: null },
      mapEntry: null,
      capabilitySlug: null,
      capabilityMatrixPaths: [],
    }
    const result = await prepareCapabilityEvidence({ decisionContext, runDir: '/nonexistent', featureId: 'TEST-X', env: {} })
    expect(result).toEqual({
      decision: decisionContext.decision,
      mapEntry: null,
      capabilitySlug: null,
      capabilityMatrixPaths: [],
      pendingReview: null,
    })
  })
})

describe('dispatchCapabilityDraftResolver', () => {
  function seedFetchManifest(runDir, featureId) {
    const contextDir = join(runDir, 'context')
    mkdirSync(contextDir, { recursive: true })
    const fetchRoot = join(contextDir, `capability_fetch_${featureId}`)
    mkdirSync(fetchRoot, { recursive: true })
    writeFileSync(join(fetchRoot, 'artifact1.txt'), 'Grounding evidence text for the draft resolver.')
    const manifest = {
      attempts: [{ status: 'ok', tool: 'http-fetch', attempt_id: 'a1', artifact_id: 'art1', artifact: 'artifact1.txt' }],
    }
    const fetchManifestPath = join(contextDir, `capability_fetch_manifest_${featureId}.json`)
    writeFileSync(fetchManifestPath, JSON.stringify(manifest))
    return fetchManifestPath
  }

  it('SIGNAL PROPAGATION: SPAWN_BRIDGE=orchestrator throws OrchestratorSpawnSignal unmodified', async () => {
    savedEnv = { ...process.env }
    process.env.SPAWN_BRIDGE = 'orchestrator'
    const featureId = 'TEST-DISPATCH-DRAFT-1'
    const runDir = tempDir('dispatch-draft-run-')
    const fetchManifestPath = seedFetchManifest(runDir, featureId)
    const decisionContext = {
      decision: { feature_type: 'parity-port', legacy_reference: 'Developer Report Editor > Data > Sorting', capability_applicability: 'required' },
    }
    let caught = null
    try {
      await dispatchCapabilityDraftResolver({ decisionContext, runDir, featureId, env: process.env, fetchManifestPath })
    } catch (err) {
      caught = err
    }
    expect(caught).not.toBeNull()
    expect(caught).toBeInstanceOf(OrchestratorSpawnSignal)
    expect(caught.manifestPath).toContain(`capability-draft-${featureId}-manifest.json`)
    expect(caught.message).toMatch(/^SPAWN_MANIFEST: /)
  })
})
