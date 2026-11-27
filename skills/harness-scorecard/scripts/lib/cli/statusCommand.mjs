// `status` — read the ledger and corrections, compute metrics. Read-only over the ledger.
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { openStore } from '../ledger/store.mjs'
import { readCorrections } from '../../../../../lib/scorecard-ledger/correctionsFile.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { catalogEntry } from '../metrics/catalog.mjs'
import { breakdown, computeAll, computeOne } from '../metrics/compute.mjs'
import { validateFilter } from '../metrics/filters.mjs'
import { isIsoDate } from '../ledger/schema.mjs'
import { traceOf } from '../metrics/trace.mjs'
import { readCodebook } from './codebookFile.mjs'
import { readSampleLines } from '../ledger/deliverySamplesFile.mjs'
import { withViewPipelines } from '../metrics/pipelineViews.mjs'
import { loadViewPipelines } from '../metrics/pipelineViewsIo.mjs'
import { sampleRows } from '../delivery/sampleRows.mjs'
import { featureRounds } from '../ui/featureRounds.mjs'
import { defectVerify } from '../ui/defectVerify.mjs'

const OPTIONS = {
  from: { type: 'string' }, to: { type: 'string' }, project: { type: 'string' }, view: { type: 'string' },
  job: { type: 'string' }, model: { type: 'string' }, metric: { type: 'string' }, trace: { type: 'boolean' },
  breakdown: { type: 'string' }, 'as-of': { type: 'string' }, 'platform-version': { type: 'string' }, pipeline: { type: 'string' }, limit: { type: 'string' },
}

const todayInShanghai = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

// The ledger's latest rows plus the delivery-sample rows of delivery-samples.jsonl (derived on read,
// SPEC-feature-delivery §5.3), all with the corrections applied.
export const loadLedger = (paths) => {
  if (!existsSync(paths.store)) return { rows: [], receipts: [], correctionsInvalid: readCorrections(paths.corrections).invalidLines }
  const store = openStore(paths.store)
  try {
    const { corrections, invalidLines } = readCorrections(paths.corrections)
    const rows = withViewPipelines([...store.latestRows(), ...sampleRows(readSampleLines(paths.dir))], loadViewPipelines())
    return { rows: applyCorrections(rows, corrections), receipts: store.receipts(), correctionsInvalid: invalidLines }
  } finally {
    store.close()
  }
}

// `--platform-version` is the filter key platformVersion (SPEC D6).
const filterFrom = (values) => ({
  ...Object.fromEntries(['from', 'to', 'project', 'view', 'job', 'model', 'pipeline'].filter((k) => values[k] !== undefined).map((k) => [k, values[k]])),
  ...(values['platform-version'] !== undefined ? { platformVersion: values['platform-version'] } : {}),
})

const DEFAULT_LIMIT = 50
const limitOf = (text) => {
  if (text === undefined) return { limit: DEFAULT_LIMIT }
  return /^[1-9]\d*$/.test(text) ? { limit: Number(text) } : { error: 'INVALID_LIMIT', limit: text }
}

// `limit` caps the entries of a view metric (areview.tc-fail-frequency); other metrics ignore it.
const single = (id, ledger, options, values) => {
  catalogEntry(id)
  const result = computeOne(id, ledger.rows, { ...options, includeUnits: Boolean(values.trace) })
  const { units, ...visible } = result
  return {
    exitCode: 0, result: visible,
    ...(values.trace ? { trace: traceOf(result) } : {}),
    ...(values.breakdown ? { breakdown: breakdown(id, ledger.rows, { ...options, dim: values.breakdown }).map((g) => ({ key: g.key, result: g.result })) } : {}),
  }
}

// `--breakdown feature` with no --metric: the Cost by feature → round totals (SPEC-plan-run-metrics M5), from the
// same featureRounds() call as /api/functions, with pricedUsd (the lower bound of a partly priced USD).
// With --metric, `feature` stays the metric's feature dimension.
const featureTotals = (rows, options) => featureRounds(rows, options).features.map(({ key, totals, pricedUsd }) => ({ key, totals, pricedUsd }))

// `--breakdown defect-stage`: the Defect verify per-stage table and the batch overhead (SPEC-verify-metrics), from the
// same defectVerify() call as /api/functions.
const defectStage = (rows, options) => {
  const { stageSummary, batchOverhead } = defectVerify(rows, options)
  return { breakdown: stageSummary, batchOverhead }
}

export const statusCommand = (paths, args) => {
  const { values } = parseArgs({ args, options: OPTIONS })
  const filter = filterFrom(values)
  const check = validateFilter(filter)
  if (!check.ok) return { exitCode: 1, error: 'INVALID_FILTER', errors: check.errors }
  const ledger = loadLedger(paths)
  if (values['as-of'] !== undefined && !isIsoDate(values['as-of'])) return { exitCode: 1, error: 'INVALID_AS_OF', asOf: values['as-of'] }
  const options = { receipts: ledger.receipts, filter, asOf: values['as-of'] ?? todayInShanghai(), codebook: readCodebook() }
  const meta = { store: paths.store, filter, asOf: options.asOf, rows: ledger.rows.length, correctionsInvalidLines: ledger.correctionsInvalid }
  const limit = limitOf(values.limit)
  if (limit.error) return { exitCode: 1, error: limit.error, limit: limit.limit }
  if (values.metric) return { ...meta, ...single(values.metric, ledger, { ...options, limit: limit.limit }, values) }
  if (values.breakdown === 'feature') return { exitCode: 0, ...meta, breakdown: featureTotals(ledger.rows, options) }
  if (values.breakdown === 'defect-stage') return { exitCode: 0, ...meta, ...defectStage(ledger.rows, options) }
  const { results, violations } = computeAll(ledger.rows, options)
  return { exitCode: 0, ...meta, results, violations }
}
