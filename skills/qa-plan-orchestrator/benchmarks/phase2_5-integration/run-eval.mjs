#!/usr/bin/env node
// phase2_5-integration offline benchmark runner (plan
// docs/superpowers/plans/2026-07-16-parity-capability-gaps-remediation.md,
// Item 6.3). Deterministic, no network, no live agents: every scenario drives
// the REAL production entry points (runPhase2_5 / runRefine and the pure
// functions around them) end-to-end, in mkdtempSync run/map/knowledge dirs,
// with every needed "agent output" pre-seeded on disk so the resolver/draft
// dispatch path is never reached (see scripts/test/runPhase2_5.test.mjs and
// scripts/test/ensureCapabilityEvidence.test.mjs for the same technique).
//
// CRITICAL INVARIANT (plan Item 6, "Shared runner invariant"): this suite
// must NEVER read or write the COMMITTED
// skills/qa-plan-orchestrator/references/parity-map/ shard dir. A digest of
// every shard's path + sha256 (sorted) is captured before the run and
// asserted byte-identical after, in a try/finally. The runner also REFUSES TO
// START if the resolved committed dir does not exist where expected, or if
// any scenario's own map dir ever resolved to it (lib/fixtures.mjs's
// freshMapDir/buildEnv assert this on every single call, not just here).
import { mkdir } from 'node:fs/promises'
import { dirname, join, resolve as pathResolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeJsonAtomic, writeFileAtomic } from '../../../../lib/json-io.mjs'
import { digestShardDir, diffDigests } from './lib/digest.mjs'
import { renderReportMarkdown } from './lib/reportFormat.mjs'
import { COMMITTED_PARITY_MAP_DIR } from './lib/fixtures.mjs'
import { scenarios } from './scenarios/index.mjs'

const BENCHMARK_DIR = dirname(fileURLToPath(import.meta.url))
const REPORTS_DIR = join(BENCHMARK_DIR, 'reports')

function printScenarioTable(results) {
  const rows = results.map((r) => ({
    num: String(r.number),
    id: r.id,
    status: r.pass ? 'PASS' : 'FAIL',
    description: r.description,
  }))
  const widths = {
    num: Math.max(...rows.map((r) => r.num.length), 1),
    id: Math.max(...rows.map((r) => r.id.length), 'id'.length),
    status: 4,
  }
  const pad = (s, w) => String(s).padEnd(w)
  console.log('')
  console.log(`${pad('#', widths.num)}  ${pad('id', widths.id)}  ${pad('status', widths.status)}  description`)
  for (const r of rows) {
    console.log(`${pad(r.num, widths.num)}  ${pad(r.id, widths.id)}  ${pad(r.status, widths.status)}  ${r.description}`)
    if (r.status === 'FAIL') {
      const failures = results.find((x) => x.number === Number(r.num))?.failures || []
      for (const f of failures) console.log(`      - ${f}`)
    }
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

// Hard safety check (not just a convention): refuse to start at all if the
// committed dir path itself resolves inside a temp dir (a sign the resolver
// or environment is misconfigured) -- this is IN ADDITION to
// lib/fixtures.mjs's per-call assertNotCommittedMapDir, which is what
// actually protects every scenario's own FQPO_PARITY_MAP_DIR.
function assertRunnerSafeToStart() {
  const resolved = pathResolve(COMMITTED_PARITY_MAP_DIR)
  if (!resolved.endsWith(join('skills', 'qa-plan-orchestrator', 'references', 'parity-map'))) {
    throw new Error(`PHASE2_5_INTEGRATION_UNSAFE_START: resolved committed parity-map dir looks wrong: ${resolved}`)
  }
}

async function runAllScenarios() {
  const results = []
  for (const scenario of scenarios) {
    let result
    try {
      result = await scenario.run()
    } catch (error) {
      result = {
        id: scenario.id, number: scenario.number, description: scenario.description,
        pass: false, failures: [`scenario threw outside its own try/catch: ${error.stack || error.message}`],
      }
    }
    results.push(result)
  }
  return results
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

async function writeReports(scenarioResults, digestCheck, passed) {
  await mkdir(REPORTS_DIR, { recursive: true })
  await writeJsonAtomic(join(REPORTS_DIR, 'report.json'), {
    generated_at: new Date().toISOString(),
    passed,
    digestCheck,
    scenarioResults,
  })
  await writeFileAtomic(join(REPORTS_DIR, 'report.md'), renderReportMarkdown({ scenarioResults, passed }, { digestCheck }))
}

async function main() {
  assertRunnerSafeToStart()

  if (scenarios.length !== 19) {
    console.error(`BENCHMARK INVALID -- expected exactly 19 scenarios, found ${scenarios.length}`)
    process.exitCode = 1
    return
  }

  const { result: scenarioResults, digestCheck } = await withDigestInvariant(runAllScenarios)

  printScenarioTable(scenarioResults)

  const allScenariosPassed = scenarioResults.every((r) => r.pass)
  const overallPassed = allScenariosPassed && digestCheck.ok
  await writeReports(scenarioResults, digestCheck, overallPassed)

  const passCount = scenarioResults.filter((r) => r.pass).length
  console.log(overallPassed ? 'ALL GATES PASSED' : 'GATE FAILURE -- see table above')
  console.log(`${passCount}/${scenarioResults.length} scenarios passed; reports written to ${REPORTS_DIR}`)
  process.exitCode = overallPassed ? 0 : 1
}

await main()
