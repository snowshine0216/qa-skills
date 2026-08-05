import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildIoRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { resolveTraceAttempt } from '../workflowState/phaseLifecycle.mjs'

export function inspectTracePath(path, { maxHashBytes = Number.POSITIVE_INFINITY } = {}) {
  try {
    const bytes = statSync(path).size
    return {
      present: true,
      bytes,
      sha256: bytes <= maxHashBytes ? createHash('sha256').update(readFileSync(path)).digest('hex') : null,
    }
  } catch {
    return { present: false, bytes: null, sha256: null }
  }
}

/** Record an input at the moment a producer has materialized and read it. Never throws. */
export async function traceMaterializedInput(ctx, path, { declared = false } = {}) {
  if (!ctx?.runDir || !ctx?.stage || !path) return
  const attempt = ctx.attempt ?? await resolveTraceAttempt(ctx.runDir, ctx.stage)
  const { present, bytes, sha256 } = inspectTracePath(path)
  await appendTrace(ctx.runDir, buildIoRecord({
    stage: ctx.stage,
    attempt,
    timestamp: nowIso(),
    direction: 'in',
    path,
    declared,
    present,
    bytes,
    sha256,
  }))
}
