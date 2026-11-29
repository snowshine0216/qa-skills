// Automation review metric drills (SPEC areview-tab-disclosure D2). Pure. A metric's own units, grouped
// pipeline → job → unit, so each level adds up to the tile: k = hits, n = hits + misses, pending apart.
// A defect unit sits under the pipeline TC that names it (the TC's jiraKeys, else the ticket's tcIds).
import { computeOne } from '../metrics/compute.mjs'
import { pipelineOf } from '../metrics/dims.mjs'
import { functionById } from '../metrics/functions.mjs'
import { hasEvidence } from './evidenceBundle.mjs'

const NO_TC = Object.freeze({ pipeline: '(no pipeline TC)', job: '—', tc: null })
const WORKFLOW_METRICS = new Set(['defect.precision', 'defect.count'])

const tally = (units) => ({
  k: units.filter((u) => u.hit === true).length,
  n: units.filter((u) => u.hit === true || u.hit === false).length,
  pending: units.filter((u) => u.hit === null).length,
})

const tcPlace = (row) => ({ pipeline: pipelineOf(row), job: row.job ?? 'unknown-job', tc: row.facts.tc ?? null })

// Defect key → the newest pipeline TC row that names it (its jiraKeys), then TC id → its newest row.
const newestFirst = (a, b) => String(b.date).localeCompare(String(a.date))
const tcIndex = (rows) => {
  const tcs = rows.filter((r) => r.lane === 'pipeline-tc' && r.facts?.origin === 'areview').sort(newestFirst)
  const byKey = new Map(tcs.flatMap((r) => (r.facts.jiraKeys ?? []).map((k) => [k, r])).reverse())
  const byTc = new Map(tcs.map((r) => [r.facts.tc, r]).reverse())
  return { byKey, byTc }
}

const defectPlace = (row, index) => {
  const named = index.byKey.get(row.facts.key ?? row.id.slice('defect:'.length))
    ?? (row.facts.tcIds ?? []).map((id) => index.byTc.get(id)).find(Boolean)
  return named ? tcPlace(named) : NO_TC
}

const placeOf = (row, index) => (row.lane === 'defect' ? defectPlace(row, index) : tcPlace(row))

const unitView = (u, place) => {
  const f = u.row.facts ?? {}
  const isDefect = u.row.lane === 'defect'
  return {
    rowId: u.row.id, key: isDefect ? (f.key ?? u.row.id.slice('defect:'.length)) : place.tc ?? u.row.id, tc: place.tc, date: u.row.date,
    hit: u.hit, reason: u.reason?.text ?? null, triage: f.triage ?? null, hand: f.hand ?? null, jiraKeys: f.jiraKeys ?? [],
    title: isDefect ? f.summary ?? null : null, evidenceId: hasEvidence(u.row) ? u.row.id : null,
  }
}

const groupBy = (items, keyOf) => [...Map.groupBy(items, keyOf).entries()]
const bySize = (a, b) => b.n + b.pending - (a.n + a.pending) || String(a.key).localeCompare(String(b.key))
const byDay = (a, b) => String(b.date).localeCompare(String(a.date)) || String(a.key).localeCompare(String(b.key), 'en', { numeric: true })

const jobLevel = ([key, placed]) => ({ key, ...tally(placed.map((p) => p.unit)), units: placed.map((p) => unitView(p.unit, p.place)).sort(byDay) })
const pipelineLevel = ([key, placed]) => ({ key, ...tally(placed.map((p) => p.unit)), jobs: groupBy(placed, (p) => p.place.job).map(jobLevel).sort(bySize) })

const workflowOptions = (id, options) => (WORKFLOW_METRICS.has(id)
  ? { ...options, extraPredicate: (r) => r.facts?.workflow === functionById('automation-review').workflow } : options)

/** id: a metric id → { total: { k, n, pending }, pipelines: [{ key, k, n, pending, jobs: [{ key, …, units }] }] }. */
export const metricDrill = (id, rows, options, index = tcIndex(rows)) => {
  const units = (computeOne(id, rows, { ...workflowOptions(id, options), includeUnits: true }).units ?? []).filter((u) => u.hit !== undefined)
  const placed = units.map((unit) => ({ unit, place: placeOf(unit.row, index) }))
  return { total: tally(units), pipelines: groupBy(placed, (p) => p.place.pipeline).map(pipelineLevel).sort(bySize) }
}

/** → { [metricId]: drill } for every Automation review metric. */
export const areviewDrills = (rows, options) => {
  const index = tcIndex(rows)
  return Object.fromEntries(functionById('automation-review').metrics.map((id) => [id, metricDrill(id, rows, options, index)]))
}
