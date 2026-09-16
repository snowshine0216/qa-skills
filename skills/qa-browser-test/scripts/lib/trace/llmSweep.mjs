// The close-time recovery half of the llm channel: it READS the dispatch rows
// this run already wrote and closes the ones whose subagent has since returned.
//
// Split from llmTrace.mjs (which writes) because this is a small reducer over the
// trace, and it runs on a different trigger. Ported from
// skills/qa-plan-orchestrator/scripts/lib/trace/llmSweep.mjs, whose header
// explains the shape; ONE deliberate difference is documented at the filter below.
//
// WHY A SWEEP AND NOT A HOOK. The process that dispatches a call writes the
// manifest and exits, so it never sees the result. The resumed process consumes
// the output through whichever collaborator that stage happens to use — there is
// no single "the agent came back" call site to hang a hook on. The stage CLOSE is
// the one point every resumed process passes through, and it is also the moment
// "did the declared output land" stops being an open question.
//
// This is NOT the completeness gate and must not be mistaken for it: the gate takes
// its expectations from TRACE_PIPELINE x events.jsonl and never from trace.jsonl.
// Reading back one's own dispatch rows to close them is the ordinary bookkeeping an
// append-only log spanning two processes requires.
import { readFile } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace, TRACE_FILENAME } from '../../../../../lib/run-trace/writer.mjs'
import { buildLlmCompletion, classifyTokens, foldLlmRecords } from '../../../../../lib/run-trace/llm.mjs'
import { resolveRuntimeAgentModel } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { resolvePromotedOutput } from '../run-reporting/promotedOutputResolver.mjs'

const NEVER_LANDED = 'the stage ended and the dispatched output never landed at'
const runPath = (runDir, path) => (isAbsolute(path) ? path : resolve(runDir, path))

// A truncated trailing line is skipped rather than thrown on: a crashed run is
// exactly when this sweep matters, and the tail is the line most likely to be
// half-written. (lib/run-trace/writer.mjs makes sure the NEXT record starts on a
// fresh line, so one crash costs one record rather than two.)
async function llmRowsOf(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, TRACE_FILENAME), 'utf8')
  } catch {
    return []
  }
  return raw.split('\n').filter(Boolean).flatMap((line) => {
    try {
      const record = JSON.parse(line)
      return record?.kind === 'llm' ? [record] : []
    } catch {
      return []
    }
  })
}

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

async function resolvedOutputOf(runDir, call) {
  const directPath = runPath(runDir, call.output_path)
  const direct = await readIfPresent(directPath)
  if (direct !== null) return { output: direct, outputPath: directPath }

  const resolved = resolvePromotedOutput({
    runDir,
    outputFile: directPath,
    label: String(call.call_id || '').split('::')[2] || undefined,
    agentName: call.agent_name,
    stage: call.stage,
  })
  if (resolved.state !== 'promoted' || !resolved.outputFile) {
    return { output: null, outputPath: directPath }
  }
  const promoted = await readIfPresent(resolved.outputFile)
  return promoted === null
    ? { output: null, outputPath: directPath }
    : { output: promoted, outputPath: resolved.outputFile }
}

async function closeOne(runDir, call, stageFailed) {
  const dispatchedOutputPath = runPath(runDir, call.output_path)
  const { output, outputPath } = await resolvedOutputOf(runDir, call)
  const promptPath = call.prompt_path ? runPath(runDir, call.prompt_path) : null
  const promptText = promptPath ? await readIfPresent(promptPath) : null
  const { tokens, tokenSource } = classifyTokens({ outputText: output, promptText })
  const callIdParts = String(call.call_id || '').split('::')
  const resolvedModel = await resolveRuntimeAgentModel({
    agentId: callIdParts[2] || null,
    agentName: call.agent_name,
    outputPath: dispatchedOutputPath,
    runtime: process.env.SUBAGENT_RUNTIME ?? null,
  })

  await appendTrace(runDir, buildLlmCompletion({
    stage: call.stage,
    attempt: call.attempt,
    timestamp: nowIso(),
    callId: call.call_id,
    agentName: call.agent_name,
    model: resolvedModel.model,
    modelSource: resolvedModel.modelSource,
    manifestPath: call.manifest_path,
    outputPath,
    promptPath,
    lifecycle: output === null ? 'failed' : 'completed',
    reason: output === null
      ? `${NEVER_LANDED} ${outputPath}${stageFailed ? ' (the stage failed)' : ''}`
      : null,
    tokens,
    tokenSource,
  }))
}

/**
 * Close every call this STAGE dispatched and never completed. Never throws.
 *
 * Idempotent: a call an earlier sweep already closed is no longer `dispatched`, so
 * foldLlmRecords skips it.
 *
 * SCOPED BY STAGE, NOT BY (stage, attempt) — the one deliberate difference from
 * qa-plan-orchestrator's sweep. The dispatching process and the resuming process
 * each resolve the stage attempt independently from the cost-events channel, so a
 * resume that observes a later attempt would leave the earlier attempt's calls
 * reading `dispatched` forever. That is a permanent, false "llm call without
 * output" on a call that completed fine — trading a real signal for noise, which
 * is worse than the narrower scope buys. The completion is written under the
 * call's OWN stage and attempt, read off the dispatch row, so the record it folds
 * into is still the right one — the widened scope changes which calls are FOUND,
 * never which row a completion lands on.
 *
 * There is deliberately no `attempt` parameter: accepting one and ignoring it would
 * read at the call site as though it narrowed something.
 */
export async function closeOpenLlmCalls(runDir, { stage, stageFailed = false } = {}) {
  if (!runDir || !stage) return
  try {
    const open = foldLlmRecords(await llmRowsOf(runDir)).filter((call) => (
      call.lifecycle === 'dispatched' && call.stage === stage && call.output_path
    ))
    for (const call of open) await closeOne(runDir, call, stageFailed)
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: llm sweep for ${stage} failed (${error.message})`)
  }
}
