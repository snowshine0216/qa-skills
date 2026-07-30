// Files the run OBSERVED itself writing — the third io shape, beside the declared
// inputs and declared outputs of stageDeclaredIo.mjs.
//
// WHY IT EXISTS. BCIN-8194's trace named 5 distinct paths across 107 io records,
// and 440 of the 458 files in its run directory rendered `undeclared` on the
// dashboard: the run produced them, nothing recorded that it had, and the
// completeness gate could promise nothing about almost any of it.
//
// WHY NOT JUST DECLARE THEM. stageDeclaredIo.mjs's header states the rule this
// module obeys: A GUESSED PATH IS STRICTLY WORSE THAN NO DECLARATION. A declared
// output that is absent is a violation, so a path no branch was ever going to
// write becomes a permanent false one — and a reader who learns to ignore one
// false violation has learned to ignore the check. Most of what this pipeline
// writes has no knowable path before it runs: shard ids, unit ids,
// content-addressed staging names.
//
// SO THESE ROWS ARE `declared: false`, and that is the whole design.
// completenessChecks.mjs's traceEvidence promotes a row to a gate promise only on
// `declared === true`, so an observed row can never produce a
// `missing_declared_artifact`. It says "the run wrote this, here is its size and
// hash" — a fact — rather than "a stage promised this", which would be an
// invention. Coverage goes up; the gate's claims stay exactly as strong as they
// were.
//
// Callers are the sites that have JUST written the file, so no path here is
// guessed either. The measurement itself is stageIoRecords' inspectPath — one
// inspector, so `bytes: 0` cannot come to mean different things in two places.
// Never throws: the negative contract in stageTrace.mjs's header covers this too.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildIoRecord } from '../../../../../lib/run-trace/events.mjs'
import { inspectPath } from './stageIoRecords.mjs'

/**
 * Record every path in `paths` as an observed output of `stage`. Never throws.
 *
 * `attempt` is the STAGE attempt the caller already resolved — never counted here,
 * or these rows would not join the stage rows they belong to.
 *
 * A null or empty path is skipped rather than recorded: a row for `""` would put a
 * nameless artifact in the ledger, and one nameless row looks exactly like a
 * hundred of them merged.
 */
export async function recordObservedOutputs(runDir, { stage, attempt, paths } = {}) {
  if (!runDir || !stage) return
  try {
    for (const path of Array.isArray(paths) ? paths : []) {
      if (typeof path !== 'string' || path.length === 0) continue
      const { present, bytes, sha256 } = inspectPath(path)
      await appendTrace(runDir, buildIoRecord({
        stage,
        attempt,
        timestamp: nowIso(),
        direction: 'out',
        path,
        declared: false,
        present,
        bytes,
        sha256,
      }))
    }
  } catch (error) {
    console.log(`WARN [run-trace] ${runDir}: observed io not recorded (${error.message})`)
  }
}
