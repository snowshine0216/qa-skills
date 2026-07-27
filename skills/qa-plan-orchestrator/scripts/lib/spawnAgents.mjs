import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { callBridge, resolveBridge } from '../../../../lib/spawn-bridge.mjs'
import { recordLlmCompletion, recordLlmDispatch, recordPromptSidecar } from './trace/llmTrace.mjs'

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

// Persist the prompt next to the planned output file so the cost-tracker can
// later estimate input tokens when the subagent fails to report usage.
// Best-effort: a write failure never blocks dispatch — but it is REPORTED
// (S5) rather than swallowed, because this sidecar is the only input-token
// signal there is and one leg of the triple the llm record joins.
async function writePromptSidecars(agents) {
  return Promise.all(agents.map(async (agent) => {
    if (!agent?.outputFile || typeof agent?.prompt !== 'string') {
      return { agent, written: false, reason: 'agent spec carries no outputFile or no prompt string' }
    }
    try {
      await mkdir(dirname(agent.outputFile), { recursive: true })
      await writeFile(`${agent.outputFile}.prompt.txt`, agent.prompt, 'utf8')
      return { agent, written: true, reason: null }
    } catch (error) {
      return { agent, written: false, reason: `${error.name}: ${error.message}` }
    }
  }))
}

// Trace context. `runDir` is threaded from the caller, never derived from an
// output path or read from the environment: a record written into the wrong run
// is worse than no record, and only the caller knows which run it is in.
const traceCtx = (opts, manifestPath) => ({
  runDir: opts?.runDir ?? null,
  phaseId: opts?.phaseId,
  manifestPath,
})

// The dispatch half of every call on this manifest, written just before the
// process exits on OrchestratorSpawnSignal. Awaited, so the append lands first.
async function onDispatch({ runDir, phaseId, manifestPath }, agents) {
  const sidecars = await writePromptSidecars(agents)
  if (!runDir) return
  for (const { agent, written, reason } of sidecars) {
    await recordPromptSidecar(runDir, { phaseId, outputFile: agent.outputFile, written, reason })
    await recordLlmDispatch(runDir, {
      phaseId,
      agentId: agent.agentId,
      agentName: agent.agentName ?? null,
      outputFile: agent.outputFile,
      manifestPath,
      promptWritten: written,
    })
  }
}

// The completion half, written by the RESUMED process that finds the output on
// disk. It re-derives the same manifest path and the same call_id the
// dispatching process used — that identity is what makes the two rows one call.
async function onCompletion({ runDir, phaseId, manifestPath }, entries) {
  if (!runDir) return
  for (const entry of entries) {
    await recordLlmCompletion(runDir, { phaseId, manifestPath, ...entry })
  }
}

async function readExistingOutputIfReady(outputFile) {
  try {
    const content = await readFile(outputFile, 'utf8')
    return content.trim().length > 0 ? content : null
  } catch {
    return null
  }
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

async function runAgentsSequentially(agents, opts = {}) {
  const results = []
  for (const agent of agents) {
    results.push(await runOneAgent(agent.agentId, agent.prompt, agent.outputFile, opts))
  }
  return results
}

// I/O: Phase 1 — fan-out to multiple source-family agents.
// With SPAWN_BRIDGE=orchestrator (production): checks for pre-computed outputs, emits a
// manifest for the outer orchestrator to dispatch in parallel, then short-circuits via
// OrchestratorSpawnSignal. All other bridges run agents sequentially via runAgentsSequentially.
export async function runSourceFamilyAgents(agents, opts = {}) {
  if (resolveBridge() === 'orchestrator') {
    const manifestPath = opts.manifestPath ?? (dirname(agents[0].outputFile) + '/.orch-phase1-manifest.json')
    const trace = traceCtx(opts, manifestPath)
    const precomputed = await Promise.all(
      agents.map(async (a) => ({
        agentId: a.agentId,
        agentName: a.agentName ?? null,
        outputFile: a.outputFile,
        output: await readExistingOutputIfReady(a.outputFile),
      }))
    )
    if (precomputed.every((entry) => entry.output !== null)) {
      await onCompletion(trace, precomputed)
      return precomputed.map((entry) => ({
        agentId: entry.agentId,
        outputFile: entry.outputFile,
        status: 'completed',
        output: entry.output,
      }))
    }
    await writeManifestFile(manifestPath, buildOrchManifest(agents))
    await onDispatch(trace, agents)
    throw new OrchestratorSpawnSignal(manifestPath)
  }
  return runAgentsSequentially(agents, opts)
}

// I/O: Phases 3–6 — run a single agent
export async function runSingleAgent(agentId, prompt, outputFile, opts = {}) {
  if (resolveBridge() === 'orchestrator') {
    // Hoisted above the readiness check so the RESUMED process names the same
    // manifest the dispatching one wrote, without having to write it again.
    const phasePrefix = opts.phaseId ? `${opts.phaseId}-` : ''
    const manifestPath = dirname(outputFile) + `/.orch-${phasePrefix}${agentId}-manifest.json`
    const trace = traceCtx(opts, manifestPath)
    const agentSpec = { agentId, prompt, outputFile, agentName: opts.agentName, outputDraftPath: opts.outputDraftPath }

    const existingOutput = await readExistingOutputIfReady(outputFile)
    if (existingOutput !== null) {
      await onCompletion(trace, [{ agentId, agentName: opts.agentName ?? null, outputFile, output: existingOutput }])
      return {
        agentId,
        outputFile,
        status: 'completed',
        output: existingOutput,
      }
    }
    await writeManifestFile(manifestPath, buildOrchManifest([agentSpec]))
    await onDispatch(trace, [agentSpec])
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
