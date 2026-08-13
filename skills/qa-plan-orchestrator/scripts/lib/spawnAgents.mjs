// Subagent dispatch. There is exactly one mode: write a manifest, record the
// dispatch half of the trace, and hand control to the orchestrating agent via
// OrchestratorSpawnSignal. The resumed process finds the output on disk and
// records the completion half.
//
// This file used to branch on a runtime-selected dispatch mode, with an inline
// fallback that piped prompts to a local LLM CLI. The 2026-07-27 BCIN-8194
// pilot proved the cost of that seam: with the selector unset, auto-detection
// silently chose the CLI, so a run measured a different model, a different tool
// set, and a token profile nothing reconciled. See CLAUDE.md "Spawn Bridge".
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname } from 'node:path'
import { buildDispatchRequest } from '../../../../lib/dispatchEnvelope.mjs'
import { dispatchReceiptPath } from '../../../../lib/run-trace/agentRegistry.mjs'
import { assertAgentIdentity } from './spawn/assertAgentIdentity.mjs'
import { relayManifestFields } from './spawn/relayManifest.mjs'
import { recordLlmCompletion, recordLlmDispatch, recordPromptSidecar } from './trace/llmTrace.mjs'
import { ensureUsageSidecars } from './spawn/usageSidecars.mjs'

export class OrchestratorSpawnSignal extends Error {
  constructor(manifestPath) {
    super(`SPAWN_MANIFEST: ${manifestPath}`)
    this.manifestPath = manifestPath
  }
}

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
async function writeManifestFile(manifestPath, manifest) {
  await mkdir(dirname(manifestPath), { recursive: true })
  const bytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`)
  await writeFile(manifestPath, bytes)
  return sha(bytes)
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
async function onDispatch({ runDir, phaseId, manifestPath }, agents, manifestDigest) {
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
      manifestDigest,
      promptWritten: written,
    })
  }
}

// The completion half, written by the RESUMED process that finds the output on
// disk. It re-derives the same manifest path and the same call_id the
// dispatching process used — that identity is what makes the two rows one call.
async function onCompletion({ runDir, phaseId, manifestPath }, entries) {
  if (phaseId === 'phase4a') await ensureUsageSidecars(entries)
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

function buildOrchManifest(agents, relay = {}) {
  return {
    ...relay,
    requests: agents.map((a) => buildDispatchRequest({
      ...(a.agentName ? { agentName: a.agentName } : {}),
      args: {
        task: a.prompt,
        label: a.agentId,
        mode: 'run',
        runtime: 'subagent',
        output_file: a.outputFile,
        dispatch_receipt_path: dispatchReceiptPath(a.outputFile),
        ...(a.outputDraftPath ? { output_draft_path: a.outputDraftPath } : {}),
      },
    })),
  }
}

export function resolveFanOutManifestPath(agents, { phaseId, manifestPath } = {}) {
  if (manifestPath) return manifestPath
  const phasePrefix = String(phaseId || 'phase1').trim() || 'phase1'
  return dirname(agents[0].outputFile) + `/.orch-${phasePrefix}-manifest.json`
}

// I/O: Phase 1 — fan-out to multiple source-family agents. Checks for
// pre-computed outputs, emits a manifest for the outer orchestrator to dispatch
// in parallel, then short-circuits via OrchestratorSpawnSignal.
export async function runSourceFamilyAgents(agents, opts = {}) {
  const manifestPath = resolveFanOutManifestPath(agents, opts)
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
  const pendingAgents = agents.filter((_, index) => precomputed[index].output === null)
  // After the readiness short-circuit, before the manifest: this gates the
  // DISPATCH, not the bookkeeping. A completion record can only follow a
  // dispatch this same gate already allowed, so covering the resume leg too
  // would buy nothing — and it would pre-empt postValidatePhase1's
  // REMEDIATION_REQUIRED (exit 2), which is the more specific diagnosis when a
  // resumed run names a source family that does not exist.
  assertAgentIdentity(pendingAgents, { phaseId: opts.phaseId })
  const manifestDigest = await writeManifestFile(manifestPath, buildOrchManifest(pendingAgents, await relayManifestFields(opts)))
  await onDispatch(trace, pendingAgents, manifestDigest)
  throw new OrchestratorSpawnSignal(manifestPath)
}

// I/O: Phases 3–6 — dispatch a single agent.
export async function runSingleAgent(agentId, prompt, outputFile, opts = {}) {
  // Hoisted above the readiness check so the RESUMED process names the same
  // manifest the dispatching one wrote, without having to write it again.
  const phasePrefix = opts.phaseId ? `${opts.phaseId}-` : ''
  const manifestPath = opts.manifestPath || dirname(outputFile) + `/.orch-${phasePrefix}${agentId}-manifest.json`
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
  // Same placement rationale as runSourceFamilyAgents above.
  assertAgentIdentity([agentSpec], { phaseId: opts.phaseId })
  const manifestDigest = await writeManifestFile(manifestPath, buildOrchManifest([agentSpec], await relayManifestFields(opts)))
  await onDispatch(trace, [agentSpec], manifestDigest)
  throw new OrchestratorSpawnSignal(manifestPath)
}
