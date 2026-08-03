// The `llm` half of the run trace — the S5 counterpart to S3's
// cli/phaseTrace.mjs (stages) and S4's trace/stepTrace.mjs (steps).
//
// It exists because the manifest, the `.prompt.txt` sidecar and the output
// artifact are three files sitting next to each other on disk with NOTHING
// linking them: no id, no timestamp pairing, no record of which agent or model
// produced the third from the first two. This module writes that link.
//
// TWO PROCESSES, ONE CALL. The LLM call happens outside node — node emits
// SPAWN_MANIFEST and exits, the agent dispatches the subagent, `--resume`
// re-enters a fresh process that finds the output already there. So the two
// ends are written by two different OS processes into an append-only file:
// `recordLlmDispatch` from the first, `recordLlmCompletion` from the second,
// both under the same `call_id`, which lib/run-trace/llm.mjs's foldLlmRecords
// joins back into one record. `deriveCallId` takes only the arguments BOTH
// processes hold, which is exactly the argument list runSingleAgent is called
// with on either side.
//
// New manifests use a parent-attested runtime receipt, then a runtime-specific
// declared profile, then honest unknown. Legacy manifests retain their static
// registry behavior. The subagent response is never a model source.
//
// Every record is built through lib/run-trace/events.mjs, and nothing here ever
// throws: a lost trace record must not be the thing that breaks a run
// (plan blind spot 10). The resulting silence is paid for by stickyFlag.mjs.
import { readFile } from 'node:fs/promises'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { resolveAgentModel, resolveRuntimeAgentModel } from '../../../../../lib/run-trace/agentRegistry.mjs'
import {
  buildLlmCompletion,
  buildLlmDispatch,
  classifyTokens,
  deriveCallId,
  promptSidecarPath,
  usageSidecarPath,
} from '../../../../../lib/run-trace/llm.mjs'
import { resolveTraceAttempt } from '../workflowState/phaseLifecycle.mjs'
import { recordStep } from './stepTrace.mjs'

export const PROMPT_SIDECAR_STEP = 'prompt_sidecar'
export const DISPATCH_RECEIPT_STEP = 'dispatch_receipt_validation'

function warn(runDir, detail) {
  // Same prefix and stream as the writer's own WARN, so a lost llm record reads
  // identically to a lost trace write in the persisted phase log.
  console.log(`WARN [run-trace] ${runDir}: llm record not written (${detail})`)
}

// The identity both processes compute independently and identically. The
// attempt comes from resolveTraceAttempt — the open cost event run.sh wrote —
// never from a counter invented here, or the llm rows would not join the stage
// rows they belong to.
async function usesReceiptProtocol(manifestPath, outputFile) {
  const text = await readIfPresent(manifestPath)
  if (text === null) return false
  try {
    return JSON.parse(text).requests?.some((request) => {
      const args = request?.openclaw?.args
      return args?.output_file === outputFile && typeof args?.dispatch_receipt_path === 'string'
    }) === true
  } catch { return false }
}

async function resolveModel(call) {
  if (!await usesReceiptProtocol(call.manifestPath, call.outputFile)) {
    return { ...resolveAgentModel(call.agentName), receiptWarning: null }
  }
  const resolved = await resolveRuntimeAgentModel({
    agentId: call.agentId,
    agentName: call.agentName,
    outputPath: call.outputFile,
    runtime: call.runtime ?? process.env.SUBAGENT_RUNTIME ?? null,
  })
  return { model: resolved.model, modelSource: resolved.modelSource, receiptWarning: resolved.warning }
}

async function identify(runDir, { phaseId, agentId, agentName, outputFile, manifestPath, callId, runtime }) {
  const attempt = await resolveTraceAttempt(runDir, phaseId)
  const { model, modelSource, receiptWarning } = await resolveModel({
    agentId, agentName, outputFile, manifestPath, runtime,
  })
  return {
    stage: phaseId,
    attempt,
    // `callId` is supplied only by the close-time sweep, which is completing a
    // call whose id the dispatching process already minted — re-deriving it
    // there would risk two spellings of one call.
    callId: callId ?? deriveCallId({ stage: phaseId, attempt, agentId, outputPath: outputFile }),
    agentName: agentName ?? null,
    model,
    modelSource,
    manifestPath: manifestPath ?? null,
    timestamp: nowIso(),
    receiptWarning,
  }
}

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

/**
 * The dispatch half: written by the process that emits the manifest, just
 * before it throws OrchestratorSpawnSignal and exits.
 *
 * `promptWritten` is threaded in rather than probed, because the caller has
 * just tried the write and knows the answer. A record claiming a `prompt_path`
 * whose sidecar failed to land would point a reader at a file that is not there.
 */
export async function recordLlmDispatch(runDir, call = {}) {
  if (!runDir) return
  try {
    const base = await identify(runDir, call)
    const { receiptWarning: _, ...identity } = base
    await appendTrace(runDir, buildLlmDispatch({
      ...identity,
      outputPath: call.outputFile,
      promptPath: call.promptWritten ? promptSidecarPath(call.outputFile) : null,
    }))
  } catch (error) {
    warn(runDir, error.message)
  }
}

/**
 * The completion half: written by the resumed process that finds the output
 * already on disk (or, under a non-orchestrator bridge, by the same process
 * that made the call).
 *
 * Tokens are classified from the artifacts, not reported by the agent. A
 * subagent that failed to capture its usage emits an all-zero `## Usage` block,
 * and classifyTokens treats that as "estimate it" exactly as the cost tracker
 * does — the two channels must not disagree about what a call cost.
 */
export async function recordLlmCompletion(runDir, call = {}) {
  if (!runDir) return
  try {
    const base = await identify(runDir, call)
    const { receiptWarning, ...identity } = base
    if (receiptWarning) {
      await recordStep(runDir, {
        phaseId: call.phaseId,
        name: DISPATCH_RECEIPT_STEP,
        status: 'failed',
        reason: receiptWarning,
      })
    }
    const promptPath = promptSidecarPath(call.outputFile)
    const promptText = await readIfPresent(promptPath)
    const usageSidecarText = await readIfPresent(usageSidecarPath(call.outputFile))
    const { tokens, tokenSource } = classifyTokens({ outputText: call.output, promptText, usageSidecarText })
    await appendTrace(runDir, buildLlmCompletion({
      ...identity,
      lifecycle: call.lifecycle,
      reason: call.reason ?? null,
      outputPath: call.outputFile,
      promptPath: promptText === null ? null : promptPath,
      tokens,
      tokenSource,
    }))
  } catch (error) {
    warn(runDir, error.message)
  }
}

/**
 * The converted `spawnAgents.mjs:26` swallow. The sidecar is informational, so
 * its write failure must stay non-fatal — but "informational" is not "invisible":
 * that file is the ONLY input-token signal the cost tracker has when a subagent
 * fails to report usage, and it is one leg of the triple the llm record joins.
 * Losing it silently degrades both channels at once.
 */
export async function recordPromptSidecar(runDir, { phaseId, outputFile, written, reason = null } = {}) {
  if (!runDir) return
  const path = promptSidecarPath(outputFile)
  await recordStep(runDir, {
    phaseId,
    name: PROMPT_SIDECAR_STEP,
    status: written ? 'ok' : 'failed',
    reason: written ? `wrote ${path}` : `${reason || 'sidecar not written'}: ${path}`,
  })
}
