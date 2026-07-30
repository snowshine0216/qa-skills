// The io half of the stage bracket: measuring a path, and writing the rows for
// whatever the declaration table says a stage reads and writes.
//
// Split out of stageTrace.mjs, which owns the stage/step/invocation records and was
// carrying this too. `inspectPath` also lives here rather than in two places:
// observedIo.mjs needs exactly the same measurement, and a second copy of it is a
// second place for `bytes: 0` to start meaning the wrong thing.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildIoRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'

export const DECLARED_IO_UNRESOLVED_STEP = 'declared_io_unresolved'

const describeError = (error) => (error instanceof Error
  ? `${error.name}: ${error.message}`
  : `non-Error thrown: ${String(error)}`)

/**
 * Measure one path: `{ present, bytes, sha256 }`. Never throws.
 *
 * bytes/sha are only meaningful for a file that is really there. `present: false`
 * with null bytes is a path we looked for and did not find; `bytes: 0` would claim a
 * real empty file, which is a different and much quieter fact.
 */
export function inspectPath(path) {
  try {
    return {
      present: true,
      bytes: statSync(path).size,
      sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    }
  } catch {
    return { present: false, bytes: null, sha256: null }
  }
}

// Wrapped for the same reason appendInvocation wraps its builder, and load-bearing
// since the input tables were filled in: every stage now resolves
// `join(runDir, …)` where ten of thirteen resolved nothing, so a caller with no
// runDir went from an empty declaration to a TypeError out of a function
// documented as never throwing. The failure is RECORDED, not swallowed — on a
// healthy run dir a table bug lands in the trace as a failed step; when the run
// dir IS the unusable thing that append fails too, and run.json's sticky flag
// already pays for that silence.
async function resolveDeclaredIo(ctx, resolveIo) {
  try {
    return resolveIo(ctx.stage, ctx.runDir)
  } catch (error) {
    await appendTrace(ctx.runDir, buildStepRecord({
      stage: ctx.stage,
      attempt: ctx.attempt,
      timestamp: nowIso(),
      name: DECLARED_IO_UNRESOLVED_STEP,
      status: 'failed',
      reason: `this stage's declared io could not be resolved, so no io rows were written: ${describeError(error)}`,
    }))
    return []
  }
}

/** Write the io rows for one direction of a stage's declaration. Never throws. */
export async function appendDeclaredIo(ctx, direction, resolveIo) {
  for (const entry of await resolveDeclaredIo(ctx, resolveIo)) {
    if (entry.direction !== direction) continue
    const { present, bytes, sha256 } = inspectPath(entry.path)
    await appendTrace(ctx.runDir, buildIoRecord({
      stage: ctx.stage,
      attempt: ctx.attempt,
      timestamp: nowIso(),
      direction,
      path: entry.path,
      // The entry's OWN flag, never a constant: stageDeclaredIo distinguishes a
      // required input from an optional read, and collapsing the two here would
      // report the normal absence of a v1 run's frozen manifest as a missing
      // required input.
      declared: entry.declared,
      present,
      bytes,
      sha256,
    }))
  }
}
