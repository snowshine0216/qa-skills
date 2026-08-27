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
import { TRACE_PIPELINE, tracePipelineFor } from '../../skills/qa-plan-orchestrator/scripts/lib/workflowState/phasePipeline.mjs'
import { readGeneratorStamp } from '../../skills/qa-plan-orchestrator/scripts/lib/generator/generatorEnv.mjs'
import { PHASE_LEGEND_NOTES } from '../../skills/qa-plan-orchestrator/scripts/lib/docs/phaseLegendNotes.mjs'
import { TRACE_PIPELINE as BROWSER_TEST_PIPELINE } from '../../skills/qa-browser-test/scripts/lib/run-context/stagePipeline.mjs'
import { STAGE_LEGEND_NOTES } from '../../skills/qa-browser-test/scripts/lib/docs/stageLegendNotes.mjs'
import { TRACE_PIPELINE as WDIO_AUTHOR_PIPELINE, pipelineForRun as wdioAuthorPipelineForRun } from '../../skills/qa-wdio-author/scripts/lib/pipeline/stagePipeline.mjs'
import { STAGE_LEGEND_NOTES as WDIO_AUTHOR_NOTES } from '../../skills/qa-wdio-author/scripts/lib/docs/stageLegendNotes.mjs'
import { COST_EVENTS_FILENAME } from '../../lib/run-trace/reportIo.mjs'
import { resolveQpoArtifactOwnership, shouldProjectQpoArtifactOwnership } from './artifactOwnership.mjs'
import {
  ABLATION_PHASE_NOTES,
  ABLATION_PIPELINE,
} from '../../skills/qa-plan-orchestrator/benchmarks/ablation-v4/lib/pipeline.mjs'
import {
  V5_PHASE_NOTES,
  V5_PIPELINE,
} from '../../skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/pipeline.mjs'
import {
  V6_PHASE_NOTES,
  V6_PIPELINE,
  pipelineForProfile as v6PipelineForProfile,
} from '../../skills/qa-plan-orchestrator/benchmarks/static-streamlined-v6/lib/pipeline.mjs'

// The legend's notes are HTML fragments — the doc they are spliced into is
// HTML. The dashboard renders every string through textContent, so they are
// flattened once here rather than the page having one innerHTML exception that
// the next field quietly joins.
const stripMarkup = (value) => String(value ?? '')
  .replace(/<[^>]*>/g, '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim()

const flattenNotes = (notes) => Object.fromEntries(
  Object.entries(notes).map(([gate, entry]) => [gate, { label: entry.label, note: stripMarkup(entry.note) }]),
)

const REGISTRY = Object.freeze({
  'qa-plan-orchestrator': Object.freeze({
    pipeline: TRACE_PIPELINE,
    pipelineForRun: (runJson) => tracePipelineFor(readGeneratorStamp(runJson)),
    phaseNotes: Object.freeze(flattenNotes(PHASE_LEGEND_NOTES)),
    costEvents: COST_EVENTS_FILENAME,
    resolveArtifactOwnership: resolveQpoArtifactOwnership,
    shouldProjectArtifactOwnership: shouldProjectQpoArtifactOwnership,
  }),
  // These notes are NOT flattened. qa-plan-orchestrator's are HTML fragments
  // spliced into an HTML card, so they arrive here needing stripMarkup;
  // STAGE_LEGEND_NOTES is authored as the plain text a reader sees, and running
  // it through the stripper would collapse whitespace in prose that has no
  // markup to strip.
  //
  // The entry used to carry `phaseNotes: {}` on the argument that a row labelled
  // by its stage id already says what it is. True, but mute: `repro_report`
  // rendered `not_run` with no stated reason where phase4c rendered one, and the
  // stage id was also being printed TWICE per row, since viewModel falls back to
  // `label: stage.stage` when no note supplies a label. Both are fixed by the
  // notes existing. The drift guard this file's header requires is
  // skills/qa-browser-test/reference/stage-legend.md, asserted to contain the
  // generator's output verbatim by scripts/test/docs/stageLegendDoc.test.mjs.
  'qa-browser-test': Object.freeze({
    pipeline: BROWSER_TEST_PIPELINE,
    phaseNotes: STAGE_LEGEND_NOTES,
    costEvents: 'events.jsonl',
  }),
  // These notes are NOT flattened. Same reason as qa-browser-test: they are
  // authored as the plain text a reader sees. Pipeline + phaseNotes +
  // costEvents are one fact; do not register the reserved rows without the
  // cost channel. Drift guard: skills/qa-wdio-author/references/stage-legend.md.
  'qa-wdio-author': Object.freeze({
    pipeline: WDIO_AUTHOR_PIPELINE,
    pipelineForRun: (runJson) => wdioAuthorPipelineForRun(runJson),
    phaseNotes: WDIO_AUTHOR_NOTES,
    costEvents: COST_EVENTS_FILENAME,
  }),
  'qa-plan-orchestrator-ablation-v4': Object.freeze({
    pipeline: ABLATION_PIPELINE,
    phaseNotes: ABLATION_PHASE_NOTES,
    costEvents: COST_EVENTS_FILENAME,
  }),
  'qa-plan-orchestrator-dynamic-template-v5': Object.freeze({
    pipeline: V5_PIPELINE,
    phaseNotes: V5_PHASE_NOTES,
    costEvents: COST_EVENTS_FILENAME,
  }),
  'qa-plan-orchestrator-static-streamlined-v6': Object.freeze({
    pipeline: V6_PIPELINE,
    pipelineForProfile: v6PipelineForProfile,
    pipelineForRun: (runJson) => v6PipelineForProfile(runJson?.experiment?.profile_id),
    phaseNotes: V6_PHASE_NOTES,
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
