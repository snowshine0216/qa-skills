// Per-skill knowledge the shared reducers deliberately do not hold.
//
// `lib/run-trace/*` is skill-agnostic on purpose: each skill owns its own phase
// list, and a run-trace module that named phase4c would have to be edited every
// time a pipeline changed. So the two skill-specific facts the dashboard needs
// live HERE, at the I/O edge, keyed by skill:
//
//   pipeline    PHASE_ORDER x stage id. The RESERVED row set — what makes L2
//               show a phase that never ran instead of silently omitting it.
//               Only needed when no run_report.json is on disk yet; a committed
//               report already carries its stages.
//   phaseNotes  gate id -> { label, note }. The committed Phase-Loop Truth
//               Table, which is drift-guarded against PHASE_ORDER by
//               buildPhaseLegendRows. It is where phase4c's `not_run` gets a
//               REASON — "conditional, exhaustive mode only" — rather than the
//               dashboard inventing one or leaving the row blank.
//   costEvents  the filename of this skill's cost channel — the completeness
//               gate's SECOND oracle, the one that says which attempts a
//               reserved phase actually had. The two skills name the same
//               builders' output differently (`cost_events.jsonl` vs
//               `events.jsonl`) and reportIo.mjs deliberately refuses to guess
//               between them, because reading the other skill's name reports a
//               phase that ran as one that never started. indexIo.mjs reads
//               BOTH names, but only for the activity tail, where the worst a
//               wrong file can do is fail to move a timestamp forward. Here it
//               decides a verdict, so it is registered rather than sniffed.
//
// A skill with no entry still renders: phases are labelled by their stage id
// and a report-less run reports that it has no report, which is the truth.
//
// PIPELINE AND CHANNEL ARE ONE FACT, NOT TWO. Registering a pipeline without
// its channel is worse than registering neither: all N rows reserve and every
// one of them reads `not_run`, so a healthy run renders as a pipeline that
// never started — a confident wrong answer in place of a visibly empty one.
//
// Nothing here is an LLM client, and nothing here may become one. Every label,
// tag and verdict this tool shows is computed by code.
import { TRACE_PIPELINE as WDIO_AUTHOR_PIPELINE, pipelineForRun as wdioAuthorPipelineForRun } from '../../skills/qa-wdio-author/scripts/lib/pipeline/stagePipeline.mjs'
import { STAGE_LEGEND_NOTES as WDIO_AUTHOR_NOTES } from '../../skills/qa-wdio-author/scripts/lib/docs/stageLegendNotes.mjs'
import { COST_EVENTS_FILENAME } from '../../lib/run-trace/reportIo.mjs'

const REGISTRY = Object.freeze({
  // These notes are NOT flattened: they are authored as the plain text a reader
  // sees. Pipeline + phaseNotes + costEvents are one fact; do not register the
  // reserved rows without the cost channel. Drift guard:
  // skills/qa-wdio-author/references/stage-legend.md.
  'qa-wdio-author': Object.freeze({
    pipeline: WDIO_AUTHOR_PIPELINE,
    pipelineForRun: (runJson) => wdioAuthorPipelineForRun(runJson),
    phaseNotes: WDIO_AUTHOR_NOTES,
    costEvents: COST_EVENTS_FILENAME,
  }),
})

const EMPTY = Object.freeze({ pipeline: [], phaseNotes: Object.freeze({}), costEvents: COST_EVENTS_FILENAME })

/**
 * The pipeline, phase legend and cost channel for one skill, or empty defaults.
 * Never throws.
 *
 * Reached through `Object.hasOwn` rather than a bare index so a skill directory
 * literally named `constructor` or `toString` answers EMPTY instead of a
 * function off Object.prototype — the skill name comes from a filesystem walk,
 * and `REGISTRY[skill].pipeline` on a prototype hit throws inside a route.
 */
export function skillProfile(skill) {
  return Object.hasOwn(REGISTRY, String(skill)) ? REGISTRY[skill] : EMPTY
}
