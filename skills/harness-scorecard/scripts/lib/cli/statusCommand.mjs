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
import { sampleRows } from '../delivery/sampleRows.mjs'

const OPTIONS = {
  from: { type: 'string' }, to: { type: 'string' }, project: { type: 'string' }, view: { type: 'string' },
  job: { type: 'string' }, model: { type: 'string' }, metric: { type: 'string' }, trace: { type: 'boolean' },
  breakdown: { type: 'string' }, 'as-of': { type: 'string' },
}

const todayInShanghai = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

// The ledger's latest rows plus the delivery-sample rows of delivery-samples.jsonl (derived on read,
// SPEC-feature-delivery §5.3), all with the corrections applied.
export const loadLedger = (paths) => {
  if (!existsSync(paths.store)) return { rows: [], receipts: [], correctionsInvalid: readCorrections(paths.corrections).invalidLines }
  const store = openStore(paths.store)
  try {
    const { corrections, invalidLines } = readCorrections(paths.corrections)
    const rows = [...store.latestRows(), ...sampleRows(readSampleLines(paths.dir))]
    return { rows: applyCorrections(rows, corrections), receipts: store.receipts(), correctionsInvalid: invalidLines }
  } finally {
    store.close()
  }
}

const filterFrom = (values) =>
  Object.fromEntries(['from', 'to', 'project', 'view', 'job', 'model'].filter((k) => values[k] !== undefined).map((k) => [k, values[k]]))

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

export const statusCommand = (paths, args) => {
  const { values } = parseArgs({ args, options: OPTIONS })
  const filter = filterFrom(values)
  const check = validateFilter(filter)
  if (!check.ok) return { exitCode: 1, error: 'INVALID_FILTER', errors: check.errors }
  const ledger = loadLedger(paths)
  if (values['as-of'] !== undefined && !isIsoDate(values['as-of'])) return { exitCode: 1, error: 'INVALID_AS_OF', asOf: values['as-of'] }
  const options = { receipts: ledger.receipts, filter, asOf: values['as-of'] ?? todayInShanghai(), codebook: readCodebook() }
  const meta = { store: paths.store, filter, asOf: options.asOf, rows: ledger.rows.length, correctionsInvalidLines: ledger.correctionsInvalid }
  if (values.metric) return { ...meta, ...single(values.metric, ledger, options, values) }
  const { results, violations } = computeAll(ledger.rows, options)
  return { exitCode: 0, ...meta, results, violations }
}
