#!/usr/bin/env node
// Dry run of the qa-wdio-fix-jobs reader: prints { rows, quarantine, receipts, notes } as JSON.
// Read-only; writes nothing. `--root <dir>` overrides the default
// <primary checkout>/output/qa-wdio-fix-jobs; `--summary` prints counts instead of every row.
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { resolveMainRepoRoot } from '../../../../../../lib/run-trace/paths.mjs'
import { readFixJobs } from './fixJobsIndex.mjs'

const tally = (values) => values.reduce((acc, v) => ({ ...acc, [String(v)]: (acc[String(v)] ?? 0) + 1 }), {})

const summarize = (result, ms) => ({
  rows: result.rows.length,
  steps: tally(result.rows.map((r) => r.facts.step)),
  approved: tally(result.rows.map((r) => r.facts.approved)),
  withPr: result.rows.filter((r) => r.facts.pr).length,
  distinctPrs: new Set(result.rows.flatMap((r) => r.facts.prs)).size,
  risky: tally(result.rows.flatMap((r) => r.facts.risky.map((f) => `${f.flag}:${f.approved}`))),
  fixBotSignal: tally(result.rows.map((r) => r.facts.fixBotSignal)),
  dispositions: tally(result.rows.map((r) => r.facts.disposition)),
  models: tally(result.rows.map((r) => r.model)),
  quarantine: tally(result.quarantine.map((q) => q.reason)),
  receipt: result.receipts.map(({ sourceId, status, itemsRead }) => ({ sourceId, status, itemsRead })),
  notes: result.notes,
  runtimeMs: ms,
})

const main = () => {
  const { values } = parseArgs({ options: { root: { type: 'string' }, summary: { type: 'boolean', default: false } } })
  const root = values.root ?? join(resolveMainRepoRoot(), 'output', 'qa-wdio-fix-jobs')
  const started = performance.now()
  const result = readFixJobs({ root })
  const ms = Math.round(performance.now() - started)
  process.stdout.write(`${JSON.stringify(values.summary ? { root, ...summarize(result, ms) } : result, null, 2)}\n`)
}

main()
