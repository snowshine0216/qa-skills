#!/usr/bin/env node
// Task 8 Step 9: the Milestone-B four-feature OFFLINE shadow gate runner
// (defect-recall run-eval precedent: deterministic, no network, no LLM, no
// browser dispatch; prints a gate table, writes gitignored reports/, non-zero
// exit on any failed gate). For BCIN-8337 / BCIN-8171 / BCED-4819 / BCIN-2681
// it builds the LEGACY and v3 schedules from the committed defect-recall
// trial snapshots via the Task 6 producer + Task 7 consumer. Features whose
// three-trial replays have not landed report missing-snapshot and FAIL —
// honest red until the Milestone-A replays land. Passing requires: v3 sidecars
// validate; legacy stays the selected execution path in shadow; every semantic
// check maps once; mandatory canaries unlock only after a simulated master
// pass; invalid/digest-mismatched sidecars fail closed; amplification and
// fixture-block gates hold.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateShadowFeature, buildShadowGates } from './lib/shadowEval.mjs'
import { renderGateTable } from '../defect-recall/lib/reportFormat.mjs'

const BENCHMARK_DIR = dirname(fileURLToPath(import.meta.url))
const DEFECT_RECALL_DIR = join(BENCHMARK_DIR, '..', 'defect-recall')
const REPORTS_DIR = join(BENCHMARK_DIR, 'reports')

async function readSnapshot(featureKey) {
  try {
    return await readFile(join(DEFECT_RECALL_DIR, 'fixtures', featureKey, 'trials', 'trial-1', 'qa_plan_final.md'), 'utf8')
  } catch {
    return null
  }
}

function printSection(title, lines) {
  console.log(`${title}:`)
  for (const line of lines.length > 0 ? lines : ['  (none)']) console.log(line)
  console.log('')
}

async function main() {
  const cases = JSON.parse(await readFile(join(DEFECT_RECALL_DIR, 'cases.json'), 'utf8'))
  const featureKeys = cases.features.map((feature) => feature.feature_key)

  const entries = []
  for (const featureKey of featureKeys) {
    const planText = await readSnapshot(featureKey)
    entries.push({ featureKey, result: await evaluateShadowFeature({ featureKey, planText }) })
  }

  const gates = buildShadowGates(entries)
  const passed = Object.values(gates).every((row) => row.ok)

  console.log('')
  console.log(renderGateTable(gates))
  console.log('')
  printSection('legacy vs v3 schedule sizes (offline, no dispatch)', entries.flatMap(({ featureKey, result }) => (
    result.legacy
      ? [`  ${featureKey}: legacy units=${result.legacy.units} checks=${result.legacy.checks} | v3 campaigns=${result.v3.campaigns} units=${result.v3.units} checks=${result.v3.checks}`]
      : [`  ${featureKey}: missing-snapshot — legacy/v3 schedules not buildable until the frozen replay lands`]
  )))
  printSection('snapshot-adapter exclusions (reported, never fabricated)', entries.flatMap(({ featureKey, result }) => (
    (result.excluded ?? []).map((row) => `  ${featureKey}: <${row.priority}> ${row.title} -> ${row.reason}`)
  )))
  printSection('sidecar validation failures', entries.flatMap(({ featureKey, result }) => (
    result.snapshotPresent && !result.sidecarValid
      ? result.sidecarFailures.map((f) => `  ${featureKey}: ${f}`)
      : []
  )))

  await mkdir(REPORTS_DIR, { recursive: true })
  await writeFile(join(REPORTS_DIR, 'report.json'), `${JSON.stringify({
    generated_at: new Date().toISOString(),
    passed,
    gates,
    features: entries.map(({ featureKey, result }) => ({ featureKey, ...result, canarySim: result.canarySim ? { ...result.canarySim, journal: undefined } : null })),
  }, null, 2)}\n`, 'utf8')

  console.log(passed
    ? 'ALL GATES PASSED'
    : 'GATE FAILURE -- missing snapshots stay red until the Milestone-A three-trial replays land; see table above')
  console.log(`reports written to ${REPORTS_DIR}`)
  process.exitCode = passed ? 0 : 1
}

await main()
