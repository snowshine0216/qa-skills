// Automation review → by pipeline: report family → Jenkins job → failed TC (SPEC-by-function §6).
// Pure. Each level's metrics are the same metric functions narrowed to that level's rows, so
// the levels add up to the tab's totals.
import { computeOne } from '../metrics/compute.mjs'
import { rowPredicate } from '../metrics/filters.mjs'
import { tcSummary } from './tcRows.mjs'

const DRILL_METRICS = ['areview.coverage', 'areview.prod-precision', 'areviewhand.conclusive', 'areview.fallback']
const jobOf = (row) => row.job ?? 'unknown-job'
// Failed TCs = rows from a daily summary (areview.coverage's population); hand-only rows are listed, not counted.
const failedCount = (tcs) => tcs.filter((r) => r.facts.inSummary !== false).length

const metricsFor = (rows, options, predicate) =>
  Object.fromEntries(DRILL_METRICS.map((id) => [id, computeOne(id, rows, { ...options, extraPredicate: predicate })]))

const groupBy = (items, keyOf) => items.reduce((map, item) => new Map(map).set(keyOf(item), [...(map.get(keyOf(item)) ?? []), item]), new Map())

const bySize = (a, b) => b.tcCount - a.tcCount || a.key.localeCompare(b.key)

export const pipelineDrill = (rows, options, pipelineOf) => {
  const keep = rowPredicate(options.filter)
  const tcs = rows.filter((r) => r.lane === 'pipeline-tc' && keep(r))
  const fixByTc = new Map(rows.filter((r) => r.lane === 'fix').map((r) => [r.facts.tc, r.facts]))
  const pipelines = [...groupBy(tcs, pipelineOf).entries()].map(([key, own]) => {
    const inPipeline = (r) => r.lane === 'pipeline-tc' && pipelineOf(r) === key
    const jobs = [...groupBy(own, jobOf).entries()].map(([job, jobTcs]) => ({
      key: job, tcCount: failedCount(jobTcs),
      metrics: metricsFor(rows, options, (r) => inPipeline(r) && jobOf(r) === job),
      tcs: jobTcs.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).map((r) => tcSummary(r, fixByTc)),
    })).sort(bySize)
    return { key, tcCount: failedCount(own), metrics: metricsFor(rows, options, inPipeline), jobs }
  }).sort(bySize)
  return { total: failedCount(tcs), pipelines }
}
