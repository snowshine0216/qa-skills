#!/usr/bin/env node
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { createDashboardRoots } from '../lib/dashboardRoots.mjs'
import { listEvalRuns, readEvalRun } from '../lib/evalReader.mjs'
import { startServer } from '../server.mjs'

const delay = milliseconds => new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds))
const assert = (valid, message) => { if (!valid) throw new Error(message) }
const codeRoot = resolve(import.meta.dirname, '..', '..', '..')
const mainRoot = resolveMainWorktreeRoot({ allowFallback: false })
const roots = createDashboardRoots({ codeRoot, mainRoot })
const server = await startServer({ testRoots: roots, port: 0, syncMode: 'cli' })
const baseUrl = `http://127.0.0.1:${server.address().port}`
let job
try {
  const response = await fetch(`${baseUrl}/api/evaluation-jobs`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: baseUrl }, body: JSON.stringify({ suite: 'all' }),
  })
  if (!response.ok) throw new Error((await response.json()).error)
  job = await response.json()
  for (let attempt = 0; attempt < 300; attempt += 1) {
    job = await fetch(`${baseUrl}/api/evaluation-jobs/${job.run_id}`).then(result => result.json())
    if (['completed', 'failed'].includes(job.status)) break
    await delay(100)
  }
} finally { await new Promise(resolveClose => server.close(resolveClose)) }

assert(job.status === 'completed', `Real evaluation did not complete: ${job.error ?? job.status}`)
const run = await readEvalRun({ evaluationRoot: roots.evaluationRoot, runId: job.run_id })
const suiteCounts = Object.fromEntries(run.result.suites.map(suite => [suite.suite, suite.cases.length]))
const golden = run.result.suites.find(suite => suite.suite === 'golden')
assert(JSON.stringify(suiteCounts) === JSON.stringify({ phase0: 14, phase45: 11, golden: 8 }), 'Real evaluation case counts changed')
assert(run.result.mutations.length === 11, 'Real evaluation must detect 11 leak mutations')
assert(run.result.network_attempts.length === 0, 'Real evaluation attempted network access')
assert(golden.cases.every(testCase => testCase.compatibility_failures.length === 0), 'Active hierarchy compatibility failed')
const runRoot = join(roots.evaluationRoot, job.run_id)
const groups = ['result.json', 'result-digest.txt', 'eval-report.md', 'eval-report.html', 'traces']
for (const name of groups) await stat(join(runRoot, name))
const comparable = (await listEvalRuns({ evaluationRoot: roots.evaluationRoot }))
  .find(item => item.suite === 'all' && !item.imported && item.run_id !== job.run_id)
const comparisonDigest = comparable
  ? (await readFile(join(roots.evaluationRoot, comparable.run_id, 'result-digest.txt'), 'utf8')).trim().replace(/^sha256:/, '')
  : null
const report = {
  schema_version: 1, run_id: job.run_id, status: job.status, output_root: runRoot,
  suite_counts: suiteCounts, case_count: run.case_count, mutation_count: run.mutation_count,
  network_attempts: run.network_attempts, result_digest: job.result_digest,
  hierarchy_compatible_cases: golden.cases.length, artifact_groups: groups,
  comparison_run_id: comparable?.run_id ?? null,
  stable_digest_match: comparisonDigest ? job.result_digest === `sha256:${comparisonDigest}` : null,
}
const evidenceRoot = join(roots.verificationRoot, 's4')
await mkdir(evidenceRoot, { recursive: true })
await writeFile(join(evidenceRoot, 'real-evaluation.json'), `${JSON.stringify(report, null, 2)}\n`)
await writeFile(join(evidenceRoot, `real-evaluation-${job.run_id}.json`), `${JSON.stringify(report, null, 2)}\n`)
const digest = (await readFile(join(runRoot, 'result-digest.txt'), 'utf8')).trim()
assert(job.result_digest === `sha256:${digest.replace(/^sha256:/, '')}`, 'Job and result digest differ')
if (comparisonDigest) assert(report.stable_digest_match, 'Repeated real evaluations changed digest')
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
