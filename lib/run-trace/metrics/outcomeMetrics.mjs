// Artifact and outcome metrics — PURE.
//
// `failure_paths_distinct` is the metric that answers point (c): a `skipped`
// step is not a health signal on its own. Four `skipped` confluence outcomes
// mean four different things, so the count that matters is of PATHS — (step,
// status, outcome code) — not of statuses. `steps_skipped` and
// `failure_paths_distinct` are both reported precisely because they answer
// different questions and one is not derivable from the other.
//
// `validation_rounds` is unmeasurable rather than 0 when run.json is absent or
// unreadable: "no rounds happened" and "we could not read the file that records
// rounds" are different findings, and only one of them is about the pipeline.
import { measured, unmeasurable } from '../schema.mjs'

const NO_RUN_JSON = 'run.json is absent or unreadable, so the validation round count has no source; '
  + 'reporting zero would claim no round ever ran'

const bytesOf = (artifact) => (Number.isFinite(artifact.bytes) ? artifact.bytes : 0)

function validationRounds(runJson) {
  if (!runJson || typeof runJson !== 'object') return unmeasurable(NO_RUN_JSON)
  const history = runJson.validation_history
  return Array.isArray(history)
    ? measured(history.length)
    : unmeasurable('run.json carries no validation_history array')
}

export const OUTCOME_METRICS = Object.freeze([
  {
    id: 'artifacts_total',
    describe: 'distinct artifact paths any phase declared it would read or write',
    extract: ({ artifacts }) => measured(artifacts.length),
  },
  {
    id: 'artifacts_missing',
    describe: 'declared OUTPUTS that are not on disk — a promise a phase made and did not keep',
    extract: ({ artifacts }) => measured(artifacts.filter((artifact) => artifact.missing).length),
  },
  {
    id: 'artifact_bytes_total',
    describe: 'summed size of artifacts whose size was measured; an unmeasured size contributes nothing',
    extract: ({ artifacts }) => measured(artifacts.reduce((total, artifact) => total + bytesOf(artifact), 0)),
  },
  {
    id: 'artifacts_unmeasured_bytes',
    describe: 'how partial artifact_bytes_total is: artifacts present with no size recorded',
    extract: ({ artifacts }) => measured(
      artifacts.filter((artifact) => artifact.present === true && !Number.isFinite(artifact.bytes)).length,
    ),
  },
  {
    id: 'steps_failed',
    describe: 'step records with status failed, across every phase',
    extract: ({ errors }) => measured(sumCounts(errors.steps_by_path, 'failed')),
  },
  {
    id: 'steps_skipped',
    describe: 'step records with status skipped — NOT a health signal on its own; see failure_paths_distinct',
    extract: ({ errors }) => measured(sumCounts(errors.steps_by_path, 'skipped')),
  },
  {
    // Counts the VIOLATION, not the instance. A future step that reports bare
    // prose groups under a null outcome code and vanishes from failure-path
    // analysis silently; this makes that regression a number a ratchet can hold
    // at zero. See lib/run-trace/errorAnalysis.mjs's outcomeCodeOf for the shape.
    id: 'steps_without_outcome_code',
    describe: 'non-ok step paths whose reason does not lead with a machine-readable outcome code',
    extract: ({ errors }) => measured(
      errors.steps_by_path.filter((path) => path.outcome_code === null).length,
    ),
  },
  {
    id: 'failure_paths_distinct',
    describe: 'distinct (step, status, outcome code) triples — four skipped confluence paths count as four',
    extract: ({ errors }) => measured(errors.steps_by_path.length),
  },
  {
    id: 'gate_failures',
    describe: 'validator gates that returned fail — an outcome of the run, not a completeness violation',
    extract: ({ errors }) => measured(errors.gate_failures.length),
  },
  {
    id: 'validation_rounds',
    describe: 'post-validation rounds recorded in run.json.validation_history',
    extract: ({ runJson }) => validationRounds(runJson),
  },
])

function sumCounts(paths, status) {
  return paths.filter((path) => path.status === status).reduce((total, path) => total + path.count, 0)
}
