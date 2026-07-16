#!/usr/bin/env node
// Frozen sibling-retrieval offline benchmark runner (spec sec 9, plan Task 19).
// Deterministic, no network: loads the committed catalog.json/cases.json,
// builds the real production ranker (rankerConfig.mjs + ranker.mjs) and a
// real fixture-backed hydrator (harness.mjs -- real page-body reads + real
// XMind conversion via xmindConvert.mjs), then runs the SAME evaluator
// production would use (evaluate.mjs). Writes reports/report.json +
// reports/report.md, prints a summary table, and exits non-zero on any
// failed gate.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { evaluateSiblingRetrieval } from '../../scripts/lib/sibling/evaluate.mjs'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { BENCHMARK_DIR, loadCorpus, buildRanker, buildHydrator } from './harness.mjs'
import { renderReportMarkdown } from './reportFormat.mjs'
import { measureStaleCacheGate } from './staleCacheGate.mjs'
import { measureProvenanceInvalidCreditedGate } from './provenanceGate.mjs'

const REPORTS_DIR = join(BENCHMARK_DIR, 'reports')

function printGateTable(gateResults) {
  const rows = Object.entries(gateResults).map(([name, gate]) => ({
    name,
    status: gate.ok ? 'PASS' : 'FAIL',
    value: typeof gate.value === 'number' ? gate.value.toFixed(4) : String(gate.value),
    threshold: String(gate.threshold),
    unit: gate.unit,
  }))
  const widths = {
    name: Math.max(...rows.map((r) => r.name.length), 'gate'.length),
    status: 4,
    value: Math.max(...rows.map((r) => r.value.length), 'value'.length),
    threshold: Math.max(...rows.map((r) => r.threshold.length), 'threshold'.length),
  }
  const pad = (s, w) => String(s).padEnd(w)
  console.log('')
  console.log(`${pad('gate', widths.name)}  ${pad('status', widths.status)}  ${pad('value', widths.value)}  ${pad('threshold', widths.threshold)}  unit`)
  for (const r of rows) {
    console.log(`${pad(r.name, widths.name)}  ${pad(r.status, widths.status)}  ${pad(r.value, widths.value)}  ${pad(r.threshold, widths.threshold)}  ${r.unit}`)
  }
  console.log('')
}

function printLegacyComparison(aggregate) {
  console.log('legacy-vs-new (positive cases, macro-averaged):')
  console.log(`  recall@5:    legacy=${aggregate.legacy_baseline.recall_at_5.toFixed(4)}  new=${aggregate.recall_at_5.toFixed(4)}`)
  console.log(`  precision@5: legacy=${aggregate.legacy_baseline.precision_at_5.toFixed(4)}  new=${aggregate.precision_at_5.toFixed(4)}`)
  console.log('')
}

async function main() {
  const { catalog, cases } = await loadCorpus()
  const ranker = buildRanker()
  const { hydrate, conversions } = await buildHydrator(catalog)

  // I1 (adversarial review): stale_cache and provenance_invalid_credited are
  // genuinely MEASURED here against real production code (runSiblingRetrieval's
  // force-refresh path; the extractSiblingProvenance/validateSiblingProvenance/
  // deriveSiblingSourceAccounting chain) on local fixtures/temp dirs -- no
  // network, fully deterministic -- rather than being hardcoded stubs.
  const staleCacheGate = await measureStaleCacheGate()
  const provenanceInvalidCreditedGate = measureProvenanceInvalidCreditedGate()
  const externalGates = { stale_cache: staleCacheGate, provenance_invalid_credited: provenanceInvalidCreditedGate }

  const result = evaluateSiblingRetrieval({ cases, catalog, ranker, hydrator: hydrate, externalGates })

  if (!result.passed && result.gateResults.case_validation) {
    console.error('BENCHMARK INVALID -- case validation failed before any scoring:')
    for (const err of result.gateResults.case_validation.errors) console.error('  - ' + err)
    process.exitCode = 1
    return
  }

  printGateTable(result.gateResults)
  printLegacyComparison(result.aggregate)

  const failedConversions = conversions.filter((c) => c.status !== 'usable')
  if (failedConversions.length > 0) {
    console.log('XMind conversion failures:')
    for (const c of failedConversions) console.log(`  - ${c.page_id}#${c.attachment_id}: ${c.status}`)
    console.log('')
  }

  await mkdir(REPORTS_DIR, { recursive: true })
  await writeJsonAtomic(join(REPORTS_DIR, 'report.json'), {
    generated_at: new Date().toISOString(),
    passed: result.passed,
    aggregate: result.aggregate,
    gateResults: result.gateResults,
    conversions: conversions.map(({ text, ...rest }) => rest),
    perCase: result.perCase.map((c) => ({
      id: c.id,
      type: c.type,
      retrieved_ids: c.retrieved_ids,
      metrics: c.metrics,
      legacy: c.legacy,
      flags: c.flags,
    })),
  })
  await writeFileAtomic(join(REPORTS_DIR, 'report.md'), renderReportMarkdown(result))

  console.log(result.passed ? 'ALL GATES PASSED' : 'GATE FAILURE -- see table above')
  console.log(`reports written to ${REPORTS_DIR}`)
  process.exitCode = result.passed ? 0 : 1
}

await main()
