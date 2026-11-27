// JSON API over a loaded ledger. Pure: (pathname, params, ledger, asOf) → { status, body }.
// Every number comes from the same metric functions as `status`.
import { reviewQueue } from '../queue/reviewQueue.mjs'
import { breakdown, computeAll, computeOne } from '../metrics/compute.mjs'
import { catalogEntry } from '../metrics/catalog.mjs'
import { canonicalMetricId } from '../metrics/functions.mjs'
import { rowPredicate, validateFilter } from '../metrics/filters.mjs'
import { latestReceipts } from '../metrics/sources.mjs'
import { labelConflicts } from '../metrics/escape.mjs'
import { stuckUnits } from '../metrics/stuck.mjs'
import { FUNCTION_ROUTES } from './functionsApi.mjs'
import { DELIVERY_ROUTES, releaseParamError, rowsOptions } from './deliveryApi.mjs'
import { tcSummary, unitNames, unitSummary } from './tcRows.mjs'
import { shapeGroups } from './unitsDisplay.mjs'
import { filterMeta } from './filterMeta.mjs'
import { tcFailFrequency } from '../metrics/tcFailFrequency.mjs'
import { ESCAPE_JQL_NOTE, escapeJql, testedFeatures } from './escapeJql.mjs'

const FILTER_KEYS = ['from', 'to', 'project', 'view', 'job', 'model', 'feature', 'platformVersion', 'pipeline']
const DIMS = ['project', 'view', 'job', 'model', 'week', 'feature', 'pipeline', 'origin', 'platform-version', 'attempt']

const reply = (status, body) => ({ status, body })
const filterFrom = (params) => Object.fromEntries(FILTER_KEYS.filter((k) => params.get(k)).map((k) => [k, params.get(k)]))

// The metric named in the query; an old function id (cost.total:rtt-verify) reads as its new one.
const metricParam = (params) => canonicalMetricId(params.get('metric'))

const knownMetric = (id) => {
  try { catalogEntry(id); return true } catch { return false }
}

const results = ({ ledger, options }) => {
  const { results: list, violations } = computeAll(ledger.rows, options)
  return reply(200, { results: list, violations, meta: { asOf: options.asOf, rows: ledger.rows.length, filter: options.filter, ...filterMeta(ledger.rows) } })
}

const breakdownRoute = ({ ledger, options, params }) => {
  const metric = metricParam(params)
  const dim = params.get('dim') ?? 'project'
  if (!knownMetric(metric)) return reply(400, { error: 'UNKNOWN_METRIC', metric })
  if (!DIMS.includes(dim)) return reply(400, { error: 'UNKNOWN_DIMENSION', dim })
  return reply(200, { metric, dim, groups: breakdown(metric, ledger.rows, { ...options, dim }) })
}

const rowsRoute = ({ ledger, options, params }) => {
  const metric = metricParam(params)
  if (!knownMetric(metric)) return reply(400, { error: 'UNKNOWN_METRIC', metric })
  const result = computeOne(metric, ledger.rows, { ...rowsOptions(metric, options, ledger), includeUnits: true })
  const units = result.units ?? []
  const names = unitNames(ledger.rows)
  const summary = (u) => unitSummary(u, names)
  const pick = (hit) => units.filter((u) => u.hit === hit).map(summary)
  const groups = { hits: pick(true), misses: pick(false), pending: pick(null), leftOut: (result.leftOut ?? []).map(summary) }
  const features = testedFeatures(ledger.rows).filter((k) => !options.filter.feature || k === options.filter.feature)
  const population = metric === 'escape.rate' ? { jql: escapeJql(features), note: ESCAPE_JQL_NOTE } : null
  return reply(200, { metric, ...shapeGroups(metric, groups, population) })
}

const tcsRoute = ({ ledger, options }) => {
  const keep = rowPredicate(options.filter)
  const fixStep = new Map(ledger.rows.filter((r) => r.lane === 'fix').map((r) => [r.facts.tc, r.facts]))
  const tcs = ledger.rows.filter((r) => r.lane === 'pipeline-tc' && keep(r))
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .map((r) => tcSummary(r, fixStep))
  return reply(200, { total: tcs.length, tcs })
}

// labelConflicts: defects carrying an AI claim label and ai-missed (SPEC-stage-3 §1).
// stuckUnits: pending New feature test units no card, date or event settles (SPEC-no-silent-pending §3).
const stuckOf = ({ ledger, options }) => {
  const queue = reviewQueue(ledger.rows, { asOf: options.asOf, jiraWrites: ledger.jiraWrites ?? [], codebook: options.codebook, tracked: options.trackedReleases })
  return stuckUnits(ledger.rows, { receipts: options.receipts, asOf: options.asOf, codebook: options.codebook, queueRowIds: new Set(queue.map((i) => i.rowId)) })
}
const coverageRoute = (input) => {
  const { ledger } = input
  const sources = latestReceipts(ledger.receipts)
  const finished = sources.map((s) => s.finishedAt).filter(Boolean).sort().at(-1) ?? null
  return reply(200, { sources, freshness: { asOf: finished }, correctionsInvalidLines: ledger.correctionsInvalid ?? [], labelConflicts: labelConflicts(ledger.rows), stuckUnits: stuckOf(input) })
}

const queueRoute = ({ ledger, options }) => reply(200, { items: reviewQueue(ledger.rows, { asOf: options.asOf, jiraWrites: ledger.jiraWrites ?? [], codebook: options.codebook, tracked: options.trackedReleases }) })

// areview.tc-fail-frequency as a table (SPEC D6, T13): the same filters, a bounded `limit` (default 50).
const DEFAULT_LIMIT = 50
const tcFailFrequencyRoute = ({ ledger, options, params }) => {
  const raw = params.get('limit')
  if (raw !== null && !/^[1-9]\d*$/.test(raw)) return reply(400, { error: 'INVALID_LIMIT', limit: raw })
  const entries = tcFailFrequency(ledger.rows, { filter: options.filter, limit: raw === null ? DEFAULT_LIMIT : Number(raw) })
  return reply(200, { entries, meta: { asOf: options.asOf, filter: options.filter, limit: raw === null ? DEFAULT_LIMIT : Number(raw), ...filterMeta(ledger.rows) } })
}

const filtersRoute = ({ ledger }) => reply(200, filterMeta(ledger.rows))

const ROUTES = { '/api/filters': filtersRoute, '/api/tc-fail-frequency': tcFailFrequencyRoute, '/api/results': results, '/api/breakdown': breakdownRoute, '/api/rows': rowsRoute, '/api/tcs': tcsRoute, '/api/coverage': coverageRoute, '/api/queue': queueRoute, ...FUNCTION_ROUTES, ...DELIVERY_ROUTES }

export const apiResponse = (pathname, params, ledger, asOf) => {
  const route = ROUTES[pathname]
  if (!route) return reply(404, { error: 'NOT_FOUND', path: pathname })
  const filter = filterFrom(params)
  const check = validateFilter(filter)
  if (!check.ok) return reply(400, { error: 'INVALID_FILTER', errors: check.errors })
  const badRelease = releaseParamError(params)
  if (badRelease) return reply(400, badRelease)
  const release = params.get('release') ?? undefined
  // L2: the tracked releases (null when the ledger does not say) decide the default release and the delivery cards.
  const trackedReleases = ledger.deliveryReleases ?? null
  return route({ ledger, params, options: { receipts: ledger.receipts, filter, asOf, codebook: ledger.codebook ?? null, release, trackedReleases } })
}
