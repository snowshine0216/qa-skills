#!/usr/bin/env node
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { resolveParityMapDir } from '../../scripts/lib/capability/parityMapStore.mjs'
import { buildClarificationPacket } from '../../scripts/lib/clarification/packet.mjs'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { digestShardDir, diffDigests } from './lib/digest.mjs'
import { evaluateClarificationCases } from './lib/evaluate.mjs'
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
    name: Math.max(...rows.map((row) => row.name.length), 'gate'.length),
    status: 4,
    value: Math.max(...rows.map((row) => row.value.length), 'value'.length),
    threshold: Math.max(...rows.map((row) => row.threshold.length), 'threshold'.length),
  }
  const pad = (value, width) => String(value).padEnd(width)
  console.log('')
  console.log(`${pad('gate', widths.name)}  ${pad('status', widths.status)}  ${pad('value', widths.value)}  ${pad('threshold', widths.threshold)}  unit`)
  for (const row of rows) {
    console.log(`${pad(row.name, widths.name)}  ${pad(row.status, widths.status)}  ${pad(row.value, widths.value)}  ${pad(row.threshold, widths.threshold)}  ${row.unit}`)
  }
  console.log('')
}

function printFamilyTable(perCase) {
  const byFamily = new Map()
  for (const row of perCase) {
    const current = byFamily.get(row.family) || { total: 0, passed: 0 }
    current.total += 1
    if (row.exactMatch) current.passed += 1
    byFamily.set(row.family, current)
  }
  const rows = [...byFamily.entries()].sort(([left], [right]) => left.localeCompare(right))
  const nameWidth = Math.max(...rows.map(([family]) => family.length), 'family'.length)
  const pad = (value, width) => String(value).padEnd(width)
  console.log(`${pad('family', nameWidth)}  passed/total  rate`)
  for (const [family, row] of rows) {
    const rate = row.total === 0 ? 0 : row.passed / row.total
    const pct = `${(rate * 100).toFixed(0)}%`
    console.log(`${pad(family, nameWidth)}  ${row.passed}/${row.total}           ${pct}`)
  }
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

async function runSuite() {
  return evaluateClarificationCases({ cases: loadCases(), buildClarificationPacket })
}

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
  printFamilyTable(result.perCase)

  const overallPassed = result.passed && digestCheck.ok
  await writeReports(result, digestCheck)

  console.log(overallPassed ? 'ALL GATES PASSED' : 'GATE FAILURE -- see table above')
  console.log(`${result.perCase.length} cases scored; reports written to ${REPORTS_DIR}`)
  process.exitCode = overallPassed ? 0 : 1
}

await main()
