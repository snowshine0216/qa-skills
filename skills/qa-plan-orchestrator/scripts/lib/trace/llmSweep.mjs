// The close-time recovery half of S5's llm instrumentation, split out of
// llmTrace.mjs (which writes records) because this READS them back: it is a
// small reducer over the trace this run has already written, and it runs on a
// different trigger.
//
// WHY IT EXISTS. spawnAgents' cache-hit hook is not on every resume path.
// Several callers hold their own "the artifact is already there" guard ABOVE
// the dispatch — resolveOrDispatchSpine returns the spine it just read and
// never re-enters runSingleAgent — so the resumed process reaches the stage
// close having passed no spawn hook at all, and the call would read as
// dispatched-and-never-finished forever. The stage close is the one point every
// phase does pass through, and it is also where "did the declared artifact
// land" first becomes a fact about the run rather than an open question.
//
// This is NOT the S6 completeness gate and must not be mistaken for it: the
// gate takes its expectations from PHASE_ORDER x cost_events.jsonl and never
// from trace.jsonl. Reading back one's own dispatch rows in order to close them
// is the ordinary bookkeeping an append-only log across two processes requires.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { foldLlmRecords } from '../../../../../lib/run-trace/llm.mjs'
import { TRACE_FILENAME } from '../../../../../lib/run-trace/writer.mjs'
import { recordLlmCompletion } from './llmTrace.mjs'

const NEVER_LANDED = 'the stage ended and the dispatched output never landed at'

// A truncated trailing line is skipped rather than thrown on: a crashed run is
// exactly when this sweep matters, and the tail is the line most likely to be
// half-written. (lib/run-trace/writer.mjs makes sure the NEXT record starts on
// a fresh line, so one crash costs one record, not two.)
async function traceRowsOf(runDir) {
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

/**
 * Close every call this stage dispatched and never completed.
 *
 * Idempotent: a call the spawn hook already completed is no longer
 * `dispatched`, so the fold skips it. Scoped to this stage and attempt — another
 * phase's open call is not this stage's business to judge. Never throws.
 */
export async function closeOpenLlmCalls(runDir, { phaseId, attempt, stageFailed = false } = {}) {
  if (!runDir) return
  try {
    const rows = await traceRowsOf(runDir)
    const relocations = relocationMapOf(rows, phaseId, attempt)
    const open = foldLlmRecords(rows).filter((call) => (
      call.lifecycle === 'dispatched' && call.stage === phaseId && call.attempt === attempt && call.output_path
    ))
    for (const call of open) await closeOne(runDir, phaseId, call, stageFailed, relocations)
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: llm sweep for ${phaseId} failed (${error.message})`)
  }
}

function relocationMapOf(rows, phaseId, attempt) {
  return new Map(rows
    .filter((row) => row.kind === 'io' && row.stage === phaseId && row.attempt === attempt && row.relocated_to)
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

async function closeOne(runDir, phaseId, call, stageFailed, relocations) {
  const resolvedPath = resolveRelocatedPath(call.output_path, relocations)
  const output = await readOutput(resolvedPath)
  const relocated = resolvedPath !== call.output_path
  await recordLlmCompletion(runDir, {
    phaseId,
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
