// Timing metrics — PURE.
//
// `longest_stage` is the clearest place in the registry where `measured(null)`
// and `unmeasurable(reason)` MUST NOT COLLAPSE, and it renders all three states:
//
//   measured(null)     the run dispatched no stage at all — a fact about the run
//   unmeasurable(...)  stages ran, and none carries both an open and an end
//                      timestamp — a hole in the instrumentation
//   measured({...})    the answer
//
// Both middle and top would render as an empty cell if the two shapes were
// merged, and the operator would have no way to tell "nothing to report" from
// "we cannot see it".
//
// Durations come from the COST TRACKER clock, not from trace record timestamps.
// It is the independent channel, it is written by bash immediately around the
// node invocation, and it therefore includes process startup — which is part of
// how long the stage actually took.
import { measured, unmeasurable } from '../schema.mjs'

const NO_FINALIZE = 'the run has no finalized_at, so its end is not a known point in time; a wall clock '
  + 'measured to "now" would change every time the report is regenerated'

const timedAttempts = (stages) => stages
  .flatMap((stage) => stage.attempts.map((attempt) => ({ ...attempt, stage: stage.stage })))
  .filter((attempt) => Number.isFinite(attempt.duration_ms))

function wallClock(runJson) {
  const start = Date.parse(String(runJson?.started_at ?? ''))
  const end = Date.parse(String(runJson?.finalized_at ?? ''))
  if (!Number.isFinite(start)) return unmeasurable('run.json carries no parsable started_at')
  if (!Number.isFinite(end)) return unmeasurable(NO_FINALIZE)
  return measured(end - start)
}

function longestStage(stages) {
  const attempts = stages.flatMap((stage) => stage.attempts)
  if (attempts.length === 0) return measured(null)

  const timed = timedAttempts(stages)
  if (timed.length === 0) {
    return unmeasurable(`${attempts.length} attempt(s) recorded and none carries both an open and an end `
      + 'timestamp in cost_events.jsonl')
  }

  const longest = timed.reduce((best, attempt) => (attempt.duration_ms > best.duration_ms ? attempt : best))
  return measured({ key: longest.key, stage: longest.stage, duration_ms: longest.duration_ms })
}

export const TIMING_METRICS = Object.freeze([
  {
    id: 'wall_clock_ms',
    describe: 'started_at to finalized_at; unmeasurable until the run finalizes',
    extract: ({ runJson }) => wallClock(runJson),
  },
  {
    id: 'stage_time_ms_total',
    describe: 'sum of attempt durations from the cost tracker clock — excludes time spent paused',
    extract: ({ stages }) => measured(timedAttempts(stages).reduce((total, attempt) => total + attempt.duration_ms, 0)),
  },
  {
    id: 'longest_stage',
    describe: 'the single slowest attempt, or why no attempt could be timed',
    extract: ({ stages }) => longestStage(stages),
  },
])
