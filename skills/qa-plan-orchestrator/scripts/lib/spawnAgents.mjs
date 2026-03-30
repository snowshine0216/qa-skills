import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { callBridge, resolveBridge } from '../../../../lib/spawn-bridge.mjs'

export class OrchestratorSpawnSignal extends Error {
  constructor(manifestPath) {
    super(`SPAWN_MANIFEST: ${manifestPath}`)
    this.manifestPath = manifestPath
  }
}

async function writeManifestFile(manifestPath, manifest) {
  await mkdir(dirname(manifestPath), { recursive: true })
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
}

function buildOrchManifest(agents) {
  return {
    requests: agents.map((a) => ({
      openclaw: {
        ...(a.agentName ? { agentName: a.agentName } : {}),
        args: { task: a.prompt, label: a.agentId, mode: 'run', runtime: 'subagent', output_file: a.outputFile, ...(a.outputDraftPath ? { output_draft_path: a.outputDraftPath } : {}) },
      },
    })),
  }
}

// I/O: run one agent and write output to outputFile
async function runOneAgent(agentId, prompt, outputFile, opts = {}) {
  try {
    const output = await callBridge(prompt, { timeout: opts.timeout ?? 300_000 })
    await mkdir(dirname(outputFile), { recursive: true })
    await writeFile(outputFile, output, 'utf8')
    return { agentId, outputFile, status: 'completed', output }
  } catch (err) {
    return { agentId, outputFile, status: 'failed', error: err.message }
  }
}

// I/O: Phase 1 — run multiple source-family agents concurrently
// Note: with SPAWN_BRIDGE=claude or codex, callBridge() uses spawnSync (blocking),
// so Promise.all serializes them. True parallelism requires SPAWN_BRIDGE=api or copilot.
export async function runSourceFamilyAgents(agents, opts = {}) {
  if (resolveBridge() === 'orchestrator') {
    const manifestPath = opts.manifestPath ?? (dirname(agents[0].outputFile) + '/.orch-phase1-manifest.json')
    await writeManifestFile(manifestPath, buildOrchManifest(agents))
    throw new OrchestratorSpawnSignal(manifestPath)
  }
  return Promise.all(agents.map((a) => runOneAgent(a.agentId, a.prompt, a.outputFile, opts)))
}

// I/O: Phases 3–6 — run a single agent
export async function runSingleAgent(agentId, prompt, outputFile, opts = {}) {
  if (resolveBridge() === 'orchestrator') {
    const phasePrefix = opts.phaseId ? `${opts.phaseId}-` : ''
    const manifestPath = dirname(outputFile) + `/.orch-${phasePrefix}${agentId}-manifest.json`
    await writeManifestFile(manifestPath, buildOrchManifest([{ agentId, prompt, outputFile, agentName: opts.agentName, outputDraftPath: opts.outputDraftPath }]))
    throw new OrchestratorSpawnSignal(manifestPath)
  }
  return runOneAgent(agentId, prompt, outputFile, opts)
}

// Guard: phases 5a and 5b require SPAWN_BRIDGE=orchestrator because the review subagent
// only writes findings — the orchestrator must apply fixes and write the output draft.
// Non-orchestrator bridges have no such apply-fixes step, so the draft would never exist.
export function requireOrchestratorBridge(phaseId) {
  const bridge = resolveBridge()
  if (bridge !== 'orchestrator') {
    throw new Error(
      `${phaseId} requires SPAWN_BRIDGE=orchestrator (got: ${bridge}). ` +
      'Phases 5a and 5b use a split review pattern where the orchestrator applies fixes. ' +
      'Run with: SPAWN_BRIDGE=orchestrator bash skills/qa-plan-orchestrator/scripts/run.sh <ISSUE_KEY>'
    )
  }
}
