// Stage-shaped metrics — PURE.
//
// Every count here is over the RESERVED row set (stageRollup's output), not over
// whatever happened to be in the trace, so `stages_not_run` is a real number and
// not the difference between two things nobody counted.
//
// `stages_paused` and `stages_failed` are deliberately separate counters.
// A spawn is a pause, not a crash: run.sh exits 0 on SPAWN_MANIFEST without
// calling the close hook, so the median run legitimately ends several phases
// paused. Folding the two would report every healthy run as a run with failures.
//
// `stages_untraced` is a claim about the INSTRUMENTATION, not about the
// pipeline: the cost tracker saw the stage and the trace did not.
import { measured } from '../schema.mjs'

const countBy = (stages, predicate) => stages.filter(predicate).length

export const STAGE_METRICS = Object.freeze([
  {
    id: 'stages_reserved',
    describe: 'phases in the pipeline, rendered whether or not they ran',
    extract: ({ stages }) => measured(countBy(stages, (stage) => stage.outcome !== 'not_reserved')),
  },
  {
    id: 'stages_ran',
    describe: 'phases with at least one attempt in cost_events.jsonl',
    extract: ({ stages }) => measured(countBy(stages, (stage) => stage.ran)),
  },
  {
    id: 'stages_not_run',
    describe: 'phases the pipeline reserves that this run never dispatched',
    extract: ({ stages }) => measured(countBy(stages, (stage) => stage.outcome === 'not_run')),
  },
  {
    id: 'stages_failed',
    describe: 'phases whose last attempt ended in a fail',
    extract: ({ stages }) => measured(countBy(stages, (stage) => stage.outcome === 'failed')),
  },
  {
    id: 'stages_paused',
    describe: 'phases waiting on a subagent — the normal end state of a spawning phase',
    extract: ({ stages }) => measured(countBy(stages, (stage) => stage.outcome === 'paused')),
  },
  {
    id: 'stages_untraced',
    describe: 'phases cost_events.jsonl recorded and trace.jsonl did not — an instrumentation gap',
    extract: ({ stages }) => measured(countBy(stages, (stage) => stage.outcome === 'untraced')),
  },
  {
    id: 'stage_attempts_total',
    describe: 'attempts across every phase, counting a re-validated round as its own attempt',
    extract: ({ stages }) => measured(stages.reduce((total, stage) => total + stage.attempts.length, 0)),
  },
])
