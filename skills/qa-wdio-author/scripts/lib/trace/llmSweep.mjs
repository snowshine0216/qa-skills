import { readFile } from 'node:fs/promises'
import { foldLlmRecords } from '../../../../../lib/run-trace/llm.mjs'
import { recordLlmCompletion, readTraceRecords } from './llmTrace.mjs'

const NEVER_LANDED = 'the stage ended and the dispatched output never landed at'

export async function closeOpenLlmCalls(runDir, {
  runId, stage, attempt, stageFailed = false,
} = {}) {
  if (!runDir) return
  try {
    const rows = await readTraceRecords(runDir)
    const relocations = relocationMapOf(rows, stage, attempt)
    const open = foldLlmRecords(rows).filter((call) => (
      call.lifecycle === 'dispatched'
      && call.stage === stage
      && call.attempt === attempt
      && call.output_path
    ))
    for (const call of open) {
      await closeOne(runDir, { runId, stage, call, stageFailed, relocations })
    }
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: llm sweep for ${stage} failed (${error.message})`)
  }
}

function relocationMapOf(rows, stage, attempt) {
  return new Map(rows
    .filter((row) => (
      row.kind === 'io' && row.stage === stage && row.attempt === attempt && row.relocated_to
    ))
    .map((row) => [row.path, row.relocated_to]))
}

function resolveRelocatedPath(path, relocations) {
  let resolved = path
  const seen = new Set()
  while (relocations.has(resolved) && !seen.has(resolved)) {
    seen.add(resolved)
    resolved = relocations.get(resolved)
  }
  return resolved
}

async function closeOne(runDir, { runId, stage, call, stageFailed, relocations }) {
  const resolvedPath = resolveRelocatedPath(call.output_path, relocations)
  const output = await readOutput(resolvedPath)
  const relocated = resolvedPath !== call.output_path
  await recordLlmCompletion(runDir, {
    runId,
    stage,
    attempt: call.attempt,
    callId: call.call_id,
    agentId: call.agent_id ?? call.call_id.split('::')[2] ?? null,
    agentName: call.agent_name,
    manifestPath: call.manifest_path,
    outputFile: resolvedPath,
    receiptOutputFile: call.output_path,
    output,
    lifecycle: output === null ? 'failed' : 'completed',
    reason: output === null
      ? `${NEVER_LANDED} ${call.output_path}${stageFailed ? ' (the stage failed)' : ''}`
      : (relocated ? `output relocated from ${call.output_path} to ${resolvedPath}` : null),
  })
}

async function readOutput(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}
