import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import {
  buildLlmCompletion,
  buildLlmDispatch,
  classifyTokens,
  deriveCallId,
  promptSidecarPath,
  usageSidecarPath,
} from '../../../../../lib/run-trace/llm.mjs'
import { TRACE_FILENAME, appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { resolveLlmModel } from './llmModelResolution.mjs'

export const PROMPT_SIDECAR_STEP = 'prompt_sidecar'
export const DISPATCH_RECEIPT_STEP = 'dispatch_receipt_validation'

function warn(runDir, detail) {
  console.log(`WARN [run-trace] ${runDir}: llm record not written (${detail})`)
}

export async function readTraceRecords(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, TRACE_FILENAME), 'utf8')
  } catch {
    return []
  }
  return raw.split('\n').filter(Boolean).flatMap((line) => {
    try {
      const record = JSON.parse(line)
      return record && typeof record === 'object' ? [record] : []
    } catch {
      return []
    }
  })
}

function hasDispatchedHalf(rows, callId) {
  return rows.some((row) => (
    row.kind === 'llm' && row.lifecycle === 'dispatched' && row.call_id === callId
  ))
}

async function identify(call) {
  const stage = call.stage
  const attempt = call.attempt
  const resolved = await resolveLlmModel({
    agentId: call.agentId,
    agentName: call.agentName,
    outputFile: call.outputFile,
    receiptOutputFile: call.receiptOutputFile,
    manifestPath: call.manifestPath,
    runtime: call.runtime,
  })
  return {
    runId: call.runId ?? null,
    stage,
    attempt,
    callId: call.callId ?? deriveCallId({
      stage, attempt, agentId: call.agentId, outputPath: call.outputFile,
    }),
    agentId: call.agentId ?? null,
    agentName: call.agentName ?? null,
    model: resolved.model,
    modelSource: resolved.modelSource,
    runtime: resolved.runtime,
    receiptRequired: resolved.receiptRequired,
    receiptStatus: resolved.receiptStatus,
    manifestPath: call.manifestPath ?? null,
    timestamp: nowIso(),
    receiptWarning: resolved.receiptWarning,
  }
}

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

async function recordStep(runDir, fields) {
  try {
    await appendTrace(runDir, buildStepRecord({ timestamp: nowIso(), ...fields }))
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: step ${fields.name} not written (${error.message})`)
  }
}

export async function recordLlmDispatch(runDir, call = {}) {
  if (!runDir) return
  try {
    const base = await identify(call)
    const { receiptWarning: _, ...identity } = base
    if (hasDispatchedHalf(await readTraceRecords(runDir), identity.callId)) return
    await appendTrace(runDir, buildLlmDispatch({
      ...identity,
      manifestDigest: call.manifestDigest,
      outputPath: call.outputFile,
      promptPath: call.promptWritten ? promptSidecarPath(call.outputFile) : null,
    }))
  } catch (error) {
    warn(runDir, error.message)
  }
}

export async function recordLlmCompletion(runDir, call = {}) {
  if (!runDir) return
  try {
    const base = await identify(call)
    const { receiptWarning, ...identity } = base
    if (receiptWarning) {
      await recordStep(runDir, {
        runId: call.runId,
        stage: call.stage,
        attempt: call.attempt,
        name: DISPATCH_RECEIPT_STEP,
        status: 'failed',
        reason: receiptWarning,
      })
    }
    const promptPath = promptSidecarPath(call.outputFile)
    const promptText = await readIfPresent(promptPath)
    const usageSidecarText = await readIfPresent(usageSidecarPath(call.outputFile))
    const { tokens, tokenSource } = classifyTokens({
      outputText: call.output, promptText, usageSidecarText,
    })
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

export async function recordPromptSidecar(runDir, {
  runId, stage, attempt, outputFile, written, reason = null,
} = {}) {
  if (!runDir) return
  const path = promptSidecarPath(outputFile)
  await recordStep(runDir, {
    runId,
    stage,
    attempt,
    name: PROMPT_SIDECAR_STEP,
    status: written ? 'ok' : 'failed',
    reason: written ? `wrote ${path}` : `${reason || 'sidecar not written'}: ${path}`,
  })
}
