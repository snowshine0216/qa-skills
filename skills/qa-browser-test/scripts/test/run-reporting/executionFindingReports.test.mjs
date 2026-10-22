import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { runReproReport } from '../../lib/run-reporting/reproReportBuilder.mjs'
import { makeRunDirFixture } from '../helpers/reproFixture.mjs'
import { setupReadyForFinalReport, runFinalReportCli, readFinalReportPrompt } from './fixtures/finalReportCliFixture.mjs'
import { finding } from './fixtures/executionFindings.mjs'

const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true }))) })
async function makeRun() {
  const root = await mkdtemp(join(tmpdir(), 'finding-reports-'))
  roots.push(root)
  const runDir = makeRunDirFixture(root, { runId: 'FR-1', scenarios: [] })
  setupReadyForFinalReport(runDir)
  return runDir
}

it('passes the same durable recipes and recovered history to final and failed/blocked reporting without rewriting results', async () => {
  const runDir = await makeRun()
  const saved = await captureExecutionFinding({ runDir, finding: finding(), secrets: [] })
  await captureExecutionFinding({ runDir, secrets: [], finding: finding({ record_id: saved.record_id,
    observation_id: 'recovered', state: 'recovered', observation: 'Save succeeded on the second trial.',
    trials: '1 failure and 1 success in 2 trials.' }) })
  await captureExecutionFinding({ runDir, secrets: [], finding: finding({ category: 'blocker', observation_id: 'block',
    context: { ...finding().context, unit_id: 'scenario-02' }, title: 'Revenue Overview filter check cannot continue',
    affected_cases: [{ id: 'scenario-02', name: 'Check Region equals North America in Revenue Overview' }],
    related_records: [{ record_id: saved.record_id, category: 'issue', title: 'Revenue Overview Save timed out' }] }) })
  await captureExecutionFinding({ runDir, secrets: [], finding: finding({ category: 'excluded_case', observation_id: 'exclude',
    context: { unit_id: 'scenario-03' }, title: 'Revenue Overview print check is manual-only',
    intended_steps: ['Click Print in Revenue Overview.'], original_disposition: 'manual-only',
    decision_reason: 'The authorized browser runner cannot verify physical print output.' }) })
  const resultPath = join(runDir, 'scenarios/scenario-02/result.json')
  const originalResult = await readFile(resultPath, 'utf8')
  const records = readExecutionFindings(runDir).records
  runFinalReportCli(runDir)
  const finalPrompt = readFinalReportPrompt(runDir)
  for (const record of records) expect(finalPrompt).toContain(record.record_path)
  expect(finalPrompt).toContain('1. Open Shared Reports > Sales.')
  expect(finalPrompt).toContain('Save succeeded on the second trial.')
  expect(finalPrompt).toContain('Username: sales.author')
  expect(finalPrompt).not.toContain('](../issues/')
  await runReproReport({ runDir, runId: 'FR-1' })
  const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
  expect(sidecar.scenarios.map((row) => row.scenario_id)).toEqual(['scenario-02'])
  expect(sidecar.execution_findings.records.map((row) => row.record_path).sort()).toEqual(records.map((row) => row.record_path).sort())
  expect(sidecar.scenarios[0].execution_findings.records.map((row) => row.category)).toEqual(['blocker'])
  expect(sidecar.scenarios[0].execution_findings.unresolved).toBe(1)
  expect(sidecar.execution_findings.records.find((row) => row.category === 'issue').history).toHaveLength(2)
  expect(await readFile(resultPath, 'utf8')).toBe(originalResult)
  const manifest = await readFile(join(runDir, 'spawn_manifest_repro_report.json'), 'utf8')
  expect(manifest).toContain('one action per numbered step')
  expect(manifest).toContain('Supporting Evidence')
}, 45000)

it('redacts report projections with primary-root runtime credentials while retaining safe URL routes and account identity', async () => {
  const runDir = await makeRun()
  const primary = await mkdtemp(join(tmpdir(), 'report-primary-'))
  roots.push(primary)
  await writeFile(join(primary, '.env'), 'T7_SHORT_PASS=pw\nT7_LONG_PASS=long-report-secret\n')
  await writeFile(join(runDir, 'context/environment.json'), JSON.stringify({ envs: { library: {
    urls: { default: 'https://qa.example/app#/reports/revenue' },
    users: { author: { user: 'sales.author', pass_env: 'T7_SHORT_PASS' } },
  } } }))
  const priorRoot = process.env.QA_SKILLS_MAIN_ROOT
  process.env.QA_SKILLS_MAIN_ROOT = primary
  try {
    const path = join(runDir, 'scenarios/scenario-02/result.json')
    const result = JSON.parse(await readFile(path, 'utf8'))
    await writeFile(path, JSON.stringify({ ...result, errors: [{ code: 'OPERATION_ABSENT', component: 'step-1', detail: 'Save timeout pw' }], observations: [
      'Tool failed with pw and long-report-secret at https://qa.example/app?project=Sales&access_token=url-secret#/reports/revenue',
    ] }))
    await captureExecutionFinding({ runDir, finding: finding({ actual: 'Failure pw and long-report-secret',
      context: { ...finding().context, url: 'https://qa.example/app?project=Sales&token=url-secret#/reports/revenue' } }) })
    const original = await readFile(path, 'utf8')
    runFinalReportCli(runDir, 'FR-1', { QA_SKILLS_MAIN_ROOT: primary })
    await runReproReport({ runDir, runId: 'FR-1' })
    const raw = await readFile(join(runDir, 'reverification_data.json'), 'utf8')
    const projection = readFinalReportPrompt(runDir) + raw
    for (const secret of ['pw', 'long-report-secret', 'url-secret']) expect(projection).not.toContain(secret)
    expect(projection).toContain('https://qa.example/app?project=Sales&token=[REDACTED]#/reports/revenue')
    expect(projection).toContain('sales.author')
    expect(JSON.parse(raw).environment).not.toHaveProperty('password')
    expect(JSON.parse(raw).environment.pass_env).toBe('T7_SHORT_PASS')
    expect(JSON.parse(raw).scenarios[0].where_broke[0].code).toBe('OPERATION_ABSENT')
    expect(await readFile(path, 'utf8')).toBe(original)
  } finally {
    if (priorRoot === undefined) delete process.env.QA_SKILLS_MAIN_ROOT
    else process.env.QA_SKILLS_MAIN_ROOT = priorRoot
  }
}, 45000)

it('keeps recovered passing findings accessible in no-dossier reports', async () => {
  const runDir = await makeRun()
  const taskPath = join(runDir, 'task.json')
  const task = JSON.parse(await readFile(taskPath, 'utf8'))
  await writeFile(taskPath, JSON.stringify({ ...task, scenarios: [{ ...task.scenarios[0], status: 'pass' }] }))
  const saved = await captureExecutionFinding({ runDir, secrets: [], finding: finding({ state: 'recovered' }) })
  const report = await runReproReport({ runDir, runId: 'FR-1' })
  expect(report.manifestPath).toBeNull()
  const text = await readFile(report.reportPath, 'utf8')
  expect(text).toContain('No failed or blocked scenarios')
  expect(text).toContain(saved.record_path)
  expect(text).toContain('recovered')
  expect(text).not.toContain('Per-scenario dossiers')
})

it('reports reconstructed source/time provenance and unavailable facts without changing the old result bytes', async () => {
  const runDir = await makeRun()
  const sourcePath = 'scenarios/scenario-02/result.json'
  const bytes = await readFile(join(runDir, sourcePath), 'utf8')
  const digest = createHash('sha256').update(bytes).digest('hex')
  await captureExecutionFinding({ runDir, secrets: [], now: '2026-10-22T06:00:00Z', finding: {
    category: 'issue', observation_id: 'reconstructed', title: 'Historical Revenue Overview Save timeout',
    context: { unit_id: 'scenario-02' }, actual: 'Historical result reports a Save timeout; current browser state unavailable.',
    observed_at: '2026-10-21T03:00:00Z', provenance: { kind: 'reconstructed', source_path: sourcePath,
      source_sha256: digest, observation_time: '2026-10-21T03:00:00Z', reconstructed_at: '2026-10-22T06:00:00Z' },
  } })
  runFinalReportCli(runDir)
  const prompt = readFinalReportPrompt(runDir)
  expect(prompt).toContain('Source artifact: scenarios/scenario-02/result.json')
  expect(prompt).toContain(`Source SHA-256: ${digest}`)
  expect(prompt).toContain('Observation time: 2026-10-21T03:00:00Z')
  expect(prompt).toContain('Reconstructed at: 2026-10-22T06:00:00Z')
  expect(prompt).toContain('Readiness: partial')
  expect(prompt).toContain('Username: Unavailable — not observed yet.')
  await runReproReport({ runDir, runId: 'FR-1' })
  expect(await readFile(join(runDir, sourcePath), 'utf8')).toBe(bytes)
  const data = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
  expect(data.scenarios[0].execution_findings.records[0].provenance.source_sha256).toBe(digest)
}, 45000)

it('exposes unreadable findings without fabricating records or changing failed dossier scope', async () => {
  const runDir = await makeRun()
  await writeFile(join(runDir, 'execution-findings'), 'preserve unreadable historical store')
  runFinalReportCli(runDir)
  const prompt = readFinalReportPrompt(runDir)
  expect(prompt).toContain('Findings availability: EXECUTION_FINDINGS_UNREADABLE')
  expect(prompt).toContain('Index unavailable')
  await runReproReport({ runDir, runId: 'FR-1' })
  const sidecar = JSON.parse(await readFile(join(runDir, 'reverification_data.json'), 'utf8'))
  expect(sidecar.execution_findings.records).toEqual([])
  expect(sidecar.execution_findings.errors[0].code).toBe('EXECUTION_FINDINGS_UNREADABLE')
  expect(sidecar.scenarios.map((row) => row.scenario_id)).toEqual(['scenario-02'])
  expect(await readFile(join(runDir, 'execution-findings'), 'utf8')).toBe('preserve unreadable historical store')
}, 45000)
