#!/usr/bin/env node
// feature-decision offline benchmark runner (plan 2026-07-16 v5, Item 6.1).
// Deterministic, no network, no live agents: loads the committed cases.json,
// runs the REAL production decision model
// (resolveFeatureDecision/featureTypeRouting.mjs — Item 1) plus a real
// parity-map shard round trip (parityMapStore.mjs — also Item 1) against a
// throwaway temp dir, scores the three hard gates, writes
// reports/report.json + reports/report.md, prints a gate table, and exits
// non-zero on any failed gate.
//
// CRITICAL INVARIANT (plan Item 6, "Shared runner invariant"): this suite
// must NEVER read or write the COMMITTED
// skills/qa-plan-orchestrator/references/parity-map/ shard dir. A digest of
// every shard's path + sha256 (sorted) is captured before the run and
// asserted byte-identical after, in a try/finally, so a bug that reaches for
// the committed dir fails the run instead of silently corrupting it.
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { resolveParityMapDir } from '../../scripts/lib/capability/parityMapStore.mjs'
import { resolveFeatureDecision } from '../../scripts/lib/featureRouting/featureTypeRouting.mjs'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { digestShardDir, diffDigests } from './lib/digest.mjs'
import { evaluateFeatureDecisionCases } from './lib/evaluate.mjs'
import { measureStoreRoundTripGate } from './lib/storeRoundTripGate.mjs'
import { renderReportMarkdown } from './lib/reportFormat.mjs'

const BENCHMARK_DIR = dirname(fileURLToPath(import.meta.url))
const REPORTS_DIR = join(BENCHMARK_DIR, 'reports')
const COMMITTED_PARITY_MAP_DIR = resolveParityMapDir({})

function loadCases() {
  const doc = JSON.parse(readFileSync(join(BENCHMARK_DIR, 'cases.json'), 'utf8'))
  return doc.cases
}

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
  for (const r of rows) console.log(`${pad(r.name, widths.name)}  ${pad(r.status, widths.status)}  ${pad(r.value, widths.value)}  ${pad(r.threshold, widths.threshold)}  ${r.unit}`)
  console.log('')
}

function printDigestCheck(digestCheck) {
  console.log(`committed parity-map shard dir (${COMMITTED_PARITY_MAP_DIR}):`)
  console.log(`  ${digestCheck.ok ? 'PASS' : 'FAIL'} — ${digestCheck.detail}`)
  console.log('')
}

function buildDigestCheck(before, after) {
  const changes = diffDigests(before, after)
  return changes.length === 0
    ? { ok: true, value: 0, threshold: 0, unit: 'changed shards', detail: `${before.length} shard(s), byte-identical before/after` }
    : { ok: false, value: changes.length, threshold: 0, unit: 'changed shards', detail: `CHANGED: ${JSON.stringify(changes)}` }
}

// Runs the case matrix + the store round-trip gate. Never touches
// COMMITTED_PARITY_MAP_DIR — the store gate uses its own mkdtempSync temp dir
// and refuses to run if that temp dir ever coincided with the committed one.
async function runSuite() {
  const cases = loadCases()
  const caseResult = evaluateFeatureDecisionCases({ cases, resolveFeatureDecision })
  if (caseResult.gateResults.case_validation) return caseResult

  const storeRoundTrip = await measureStoreRoundTripGate({ committedDir: COMMITTED_PARITY_MAP_DIR })
  return { ...caseResult, gateResults: { ...caseResult.gateResults, store_roundtrip_fidelity: storeRoundTrip },
    passed: caseResult.passed && storeRoundTrip.ok }
}

// The runner invariant (plan Item 6): a digest of the COMMITTED shard dir is
// captured before the run and compared after, in a literal try/finally —
// finally always runs (crash or success), always prints the check, and lets
// an unexpected exception from `fn()` propagate afterward unmodified.
async function withDigestInvariant(fn) {
  const before = await digestShardDir(COMMITTED_PARITY_MAP_DIR)
  let result
  let digestCheck
  try {
    result = await fn()
  } finally {
    const after = await digestShardDir(COMMITTED_PARITY_MAP_DIR)
    digestCheck = buildDigestCheck(before, after)
    printDigestCheck(digestCheck)
  }
  return { result, digestCheck }
}

async function writeReports(result, digestCheck) {
  await mkdir(REPORTS_DIR, { recursive: true })
  await writeJsonAtomic(join(REPORTS_DIR, 'report.json'), {
    generated_at: new Date().toISOString(),
    passed: result.passed,
    gateResults: result.gateResults,
    digestCheck,
    perCase: result.perCase,
  })
  await writeFileAtomic(join(REPORTS_DIR, 'report.md'), renderReportMarkdown(result, { digestCheck }))
}

async function main() {
  const { result, digestCheck } = await withDigestInvariant(runSuite)

  if (result.gateResults.case_validation) {
    console.error('BENCHMARK INVALID -- case validation failed before any scoring:')
    for (const err of result.gateResults.case_validation.errors) console.error('  - ' + err)
    process.exitCode = 1
    return
  }

  printGateTable(result.gateResults)

  const overallPassed = result.passed && digestCheck.ok
  await writeReports(result, digestCheck)

  console.log(overallPassed ? 'ALL GATES PASSED' : 'GATE FAILURE -- see table above')
  console.log(`${result.perCase.length} cases scored; reports written to ${REPORTS_DIR}`)
  process.exitCode = overallPassed ? 0 : 1
}

await main()
