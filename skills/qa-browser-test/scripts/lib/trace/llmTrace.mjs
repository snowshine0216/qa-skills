// The `llm` half of qa-browser-test's run trace, for the calls that are NOT
// unit-grain — the dependency classifier, the test planner, the reviewer, the
// report summarizer, the re-verification writer.
//
// WHY IT EXISTS. unitTrace.mjs already records one call per scenario and object
// unit, which on BCIN-8194 was all 25 llm records in a 531-line trace. The five
// stages above dispatched real subagents and appeared in the trace as a stage
// bracket and nothing else: no agent name, no model, no output, and no prompt —
// because the prompt is not a file. It lives inline in the manifest's `args.task`,
// 16 KB to 80 KB of it, and nothing ever pointed at it. This module writes the
// prompt out and records the link.
//
// TWO PROCESSES, ONE CALL — the same shape qa-plan-orchestrator's llmTrace.mjs
// describes, because it is the same constraint. Node writes the manifest and
// exits; the orchestrator dispatches the subagent; a resumed process finds the
// output already on disk. So this module writes only the DISPATCH half, and
// llmSweep.mjs writes the completion from whichever later process closes the
// stage. lib/run-trace/llm.mjs's foldLlmRecords joins them by `call_id`.
//
// NOTHING HERE MAY BREAK A RUN. stageTrace.mjs states the negative contract for
// the whole channel; this module is called from inside it, so every failure — an
// absent manifest, unparsable JSON, an unwritable sidecar — is a warning and a
// missing record, never an exception. A lost trace record costs the run nothing;
// the resulting silence is paid for by run.json's sticky flag.
//
// THE MODEL COMES FROM THE REGISTRY, never from the subagent. A subagent that
// mis-states its own model is indistinguishable from one telling the truth.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, resolve } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { resolveRuntimeAgentModel, withDispatchReceiptPaths } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { buildLlmDispatch, llmCallsFromManifest } from '../../../../../lib/run-trace/llm.mjs'
import { recordTraceWriteFailure } from '../../../../../lib/run-trace/stickyFlag.mjs'
import { unitCallIdentityFromRequest } from './unitCallIdentity.mjs'

function warn(runDir, detail) {
  // Same prefix and stream as the writer's own WARN, so a lost llm record reads
  // identically to a lost trace write in the persisted stage log.
  console.log(`WARN [run-trace] ${runDir}: llm record not written (${detail})`)
}

const describe = (error) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error))
const runPath = (runDir, path) => (isAbsolute(path) ? path : resolve(runDir, path))

/**
 * The verbatim prompt text for one manifest request, or null.
 *
 * `args.task` is where every qa-browser-test dispatch site puts it. Read from the
 * manifest rather than threaded in by the caller: the manifest is already on disk
 * by the time a stage pauses, and re-deriving the prompt would risk recording text
 * that differs from what the subagent will actually be handed.
 */
const promptTextOf = (request) => {
  const task = dispatchOf(request).args?.task
  return typeof task === 'string' && task.length > 0 ? task : null
}

/**
 * Write the prompt sidecar and report whether it landed.
 *
 * The record must not claim a `prompt_path` whose file failed to write — that
 * would point a reader at nothing — so this returns the path only on success.
 * The failure is warned about rather than thrown: the sidecar is the only
 * input-token signal the cost tracker has when a subagent reports no usage, so
 * losing it silently degrades two channels at once, but losing it loudly must
 * still not stop the stage.
 */
async function writePromptSidecar(runDir, promptPath, text) {
  if (!promptPath || text === null) return null
  try {
    await mkdir(dirname(promptPath), { recursive: true })
    await writeFile(promptPath, text, 'utf8')
    return promptPath
  } catch (error) {
    const reason = `prompt sidecar not written to ${promptPath}: ${describe(error)}`
    warn(runDir, reason)
    await recordTraceWriteFailure(runDir, { reason, at: nowIso() })
    return null
  }
}

async function readManifest(runDir, manifestPath) {
  if (!manifestPath) return null
  try {
    return JSON.parse(await readFile(manifestPath, 'utf8'))
  } catch (error) {
    warn(runDir, `manifest ${manifestPath} could not be read: ${describe(error)}`)
    return null
  }
}

async function persistReceiptProtocol(runDir, manifestPath, manifest) {
  const enriched = withDispatchReceiptPaths(manifest)
  try {
    await writeFile(manifestPath, `${JSON.stringify(enriched, null, 2)}\n`, 'utf8')
  } catch (error) {
    const reason = `dispatch receipt paths not written to ${manifestPath}: ${describe(error)}`
    warn(runDir, reason)
    await recordTraceWriteFailure(runDir, { reason, at: nowIso() })
  }
  return enriched
}

/**
 * Record the dispatch half for every request in one spawn manifest, writing each
 * request's prompt to a readable sidecar first. Never throws.
 *
 * `attempt` is the STAGE attempt, passed in by the caller that already resolved it
 * from the cost-events channel — never counted here, or the llm rows would not
 * join the stage rows they belong to.
 *
 * A request `llmCallsFromManifest` cannot identify (no `output_file` or no
 * `label`) yields no record at all. That is deliberate: a call id derived from a
 * missing output path would collide with every other such request in the run, and
 * folding them together would report several calls as one.
 */
export async function recordManifestDispatch(runDir, { stage, attempt, manifestPath } = {}) {
  if (!runDir) return
  try {
    const loaded = await readManifest(runDir, manifestPath)
    if (!loaded) return
    const manifest = await persistReceiptProtocol(runDir, manifestPath, loaded)

    const calls = llmCallsFromManifest(manifest, { stage, attempt })
    const requests = Array.isArray(manifest.requests) ? manifest.requests : []

    for (const call of calls) {
      // Matched by output path rather than by index: llmCallsFromManifest drops
      // the requests it cannot identify, so the two lists are not parallel.
      const request = requests.find((entry) => dispatchOf(entry).args?.output_file === call.outputPath)
      const outputPath = runPath(runDir, call.outputPath)
      const promptPath = await writePromptSidecar(runDir, runPath(runDir, call.promptPath), promptTextOf(request))
      const resolvedModel = await resolveRuntimeAgentModel({
        agentId: call.agentId,
        agentName: call.agentName,
        outputPath,
        runtime: process.env.SUBAGENT_RUNTIME ?? null,
      })
      const unitIdentity = unitCallIdentityFromRequest({ stage, attempt, request })

      await appendTrace(runDir, buildLlmDispatch({
        stage,
        attempt,
        timestamp: nowIso(),
        callId: unitIdentity?.callId ?? call.callId,
        agentName: call.agentName,
        model: resolvedModel.model,
        modelSource: resolvedModel.modelSource,
        manifestPath,
        outputPath,
        promptPath,
      }))
    }
  } catch (error) {
    warn(runDir, describe(error))
  }
}
