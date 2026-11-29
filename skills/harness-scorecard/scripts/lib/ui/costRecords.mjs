// The records behind a function's Spend and time (SPEC-unit-details §2.4, SPEC-records-only T39). Pure: the same
// task-metric records as cost.total:<function> (metrics/taskTotals.mjs, inside the filter), each with its path
// under output/, its key, model, attempts, the cost it pays the function and that cost's source (the record's
// llm_cost_source, and the stored row a backfilled record came from), or why it has no cost, in words.
// A function with no task source (Formal verification) has none.
import { featureKeyOf, pipelineOf } from '../metrics/dims.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { FUNCTION_TASK_SOURCES, taskShares } from '../metrics/taskCost.mjs'
import { attemptView } from './evidenceParts.mjs'
import { rerunOf } from '../metrics/reruns.mjs'

const NO_COST = 'no cost in the record: an attempt has no llm_cost_usd'

// pipeline: the record's pipeline ('—' when it names none), for the Automation review record table.
// job: the record's job; rerunOf: the base run of a same-day `-N` re-run, else null (issue #1307).
const view = ({ row, costUsd, elapsedSeconds }) => {
  const f = row.facts
  return {
    rowId: row.id, path: row.source?.ref ?? null, date: row.date, skill: f.skill, taskType: f.taskType ?? null, runId: f.runId ?? null, rerunOf: rerunOf(f.runId), job: row.job ?? null,
    key: featureKeyOf(f), pipeline: pipelineOf(row), tcId: f.tcId ?? null, model: row.model ?? null, costUsd, costSource: f.costSource ?? null, elapsedSeconds,
    backfillFrom: f.context?.backfill_from ?? null, costNote: costUsd === null ? NO_COST : null,
    attempts: (f.attempts ?? []).map(attemptView),
  }
}

const newestFirst = (a, b) => String(b.date).localeCompare(String(a.date)) || String(a.path).localeCompare(String(b.path))

// fn: a FUNCTIONS entry; options: { filter } → the record views, newest first.
export const costRecords = (fn, rows, { filter }) => (FUNCTION_TASK_SOURCES[fn.id] ?? [])
  .flatMap((source) => taskShares(source, rows, rowPredicate(filter)))
  .map(view).sort(newestFirst)
