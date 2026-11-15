// JSON API over a loaded ledger. Pure: (pathname, params, ledger, asOf) → { status, body }.
// Every number comes from the same metric functions as `status`.
import { reviewQueue } from '../queue/reviewQueue.mjs'
import { breakdown, computeAll, computeOne } from '../metrics/compute.mjs'
import { catalogEntry } from '../metrics/catalog.mjs'
import { rowPredicate, validateFilter } from '../metrics/filters.mjs'
import { latestReceipts } from '../metrics/sources.mjs'

const FILTER_KEYS = ['from', 'to', 'project', 'view', 'job', 'model']
const DIMS = ['project', 'view', 'job', 'model', 'week']

const reply = (status, body) => ({ status, body })
const filterFrom = (params) => Object.fromEntries(FILTER_KEYS.filter((k) => params.get(k)).map((k) => [k, params.get(k)]))

const rowSummary = (row) => ({
  rowId: row.id, date: row.date, tc: row.facts.tc ?? row.facts.key ?? null,
  job: row.job, view: row.view, project: row.project, source: row.source.ref,
})

const knownMetric = (id) => {
  try { catalogEntry(id); return true } catch { return false }
}

const results = ({ ledger, options }) => {
  const { results: list, violations } = computeAll(ledger.rows, options)
  return reply(200, { results: list, violations, meta: { asOf: options.asOf, rows: ledger.rows.length, filter: options.filter } })
}

const breakdownRoute = ({ ledger, options, params }) => {
  const metric = params.get('metric')
  const dim = params.get('dim') ?? 'project'
  if (!knownMetric(metric)) return reply(400, { error: 'UNKNOWN_METRIC', metric })
  if (!DIMS.includes(dim)) return reply(400, { error: 'UNKNOWN_DIMENSION', dim })
  return reply(200, { metric, dim, groups: breakdown(metric, ledger.rows, { ...options, dim }) })
}

const rowsRoute = ({ ledger, options, params }) => {
  const metric = params.get('metric')
  if (!knownMetric(metric)) return reply(400, { error: 'UNKNOWN_METRIC', metric })
  const units = computeOne(metric, ledger.rows, { ...options, includeUnits: true }).units ?? []
  const pick = (hit) => units.filter((u) => u.hit === hit).map((u) => ({ ...rowSummary(u.row), corrected: u.corrected }))
  return reply(200, { metric, hits: pick(true), misses: pick(false), pending: pick(null) })
}

const tcsRoute = ({ ledger, options }) => {
  const keep = rowPredicate(options.filter)
  const fixStep = new Map(ledger.rows.filter((r) => r.lane === 'fix').map((r) => [r.facts.tc, r.facts]))
  const tcs = ledger.rows.filter((r) => r.lane === 'pipeline-tc' && keep(r))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .map((r) => ({
      ...rowSummary(r), triage: r.facts.triage, finalTriage: r.facts.finalTriage ?? null, hand: r.facts.hand, fallbackReason: r.facts.fallbackReason,
      jiraKeys: r.facts.jiraKeys ?? [], known: Boolean(r.facts.known), fix: fixStep.get(r.facts.tc) ?? null,
      corrected: (r.corrections?.length ?? 0) > 0,
    }))
  return reply(200, { total: tcs.length, tcs })
}

const coverageRoute = ({ ledger }) => {
  const sources = latestReceipts(ledger.receipts)
  const finished = sources.map((s) => s.finishedAt).filter(Boolean).sort().at(-1) ?? null
  return reply(200, { sources, freshness: { asOf: finished }, correctionsInvalidLines: ledger.correctionsInvalid ?? [] })
}

const queueRoute = ({ ledger, options }) => reply(200, { items: reviewQueue(ledger.rows, { asOf: options.asOf }) })

const ROUTES = { '/api/results': results, '/api/breakdown': breakdownRoute, '/api/rows': rowsRoute, '/api/tcs': tcsRoute, '/api/coverage': coverageRoute, '/api/queue': queueRoute }

export const apiResponse = (pathname, params, ledger, asOf) => {
  const route = ROUTES[pathname]
  if (!route) return reply(404, { error: 'NOT_FOUND', path: pathname })
  const filter = filterFrom(params)
  const check = validateFilter(filter)
  if (!check.ok) return reply(400, { error: 'INVALID_FILTER', errors: check.errors })
  return route({ ledger, params, options: { receipts: ledger.receipts, filter, asOf } })
}
