import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
const json = (path, value) => writeFile(path, JSON.stringify(value))
async function fixture(version) {
  const runDir = await mkdtemp(join(tmpdir(), 'qr-'))
  roots.push(runDir)
  const id = version === 1 ? 'scenario-01' : 'scenario-01--Library-Report--authoring'
  const task = defaultTask('RESUME', '/plan.md', null, {})
  task.scenarios = [{ id, title: 'Save Revenue Overview', priority: 'P1', status: 'pending', depends_on: [] }]
  const run = { ...defaultRun('RESUME'), capture: { c3Enabled: false }, strategy_test_run_dir: '/tmp/no-strategy' }
  const state = { task, run, taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json') }
  await json(state.taskPath, task)
  await json(state.runPath, run)
  await mkdir(join(runDir, 'context'))
  await json(join(runDir, 'context', 'environment.json'), { envs: {}, project: 'Sales Analytics', headless: true })
  await json(join(runDir, 'objects_to_create.json'), { standalone_files: [], strategy_objects: [] })
  if (version === 2) {
    await json(join(runDir, 'coverage_execution_manifest.json'), { coverage_contract_version: 2,
      source_scenarios: [{ id: 'scenario-01', title: 'Save Revenue Overview', priority: 'P1' }],
      execution_units: [{ id, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring',
        kind: 'browser', coverage_depth: 'master' }], checks: [], dependencies: [] })
    await writeFile(join(runDir, 'test_progress.md'), `# Test Progress — RESUME
<!-- coverage_contract_version: 2 -->
## Scenarios
<!-- unit: ${id} -->
### ${id} — Save Revenue Overview
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)
**Setup:**
1. [ ] Click Save.
**Checks:**
(none)
`)
  }
  return { runDir, state, id }
}
const issue = (id) => ({ category: 'issue', observation_id: 'first-timeout', title: 'Save Revenue Overview times out',
  context: { unit_id: id, mode: 'normal', attempt: 1, url: 'https://qa.example/Library/app',
    username: 'sales.author', role: 'Author', environment: 'QA East', project: 'Sales Analytics', build: '2026.10' },
  affected_cases: [{ id, name: 'Save Revenue Overview' }], object_names: ['Revenue Overview'],
  steps: ['Click Save.'], current_state: 'Document model load timeout dialog is visible.',
  reset: 'Close Revenue Overview without saving.', next_action: 'Click OK, then wait ten seconds before Save.',
  observation: 'The Save action timed out.', actual: 'Document model load timeout is visible.' })

it.each([1, 2])('v%s restart reads and repairs persisted handoff before selecting work and inlines resume facts', async (version) => {
  const { runDir, state, id } = await fixture(version)
  const saved = await captureExecutionFinding({ runDir, finding: issue(id) })
  await rm(join(runDir, 'execution-findings', 'index.md'))
  await rm(join(runDir, saved.record_path))
  const outcome = await runExecution(state, { runDir, sessionOwnerDir: runDir }).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  const manifest = JSON.parse(await readFile(outcome.manifestPath, 'utf8'))
  const prompt = manifest.requests[0].dispatch.args.task
  expect(prompt).toContain('## Persisted execution handoff — read before browser actions')
  expect(prompt).toContain('Document model load timeout dialog is visible.')
  expect(prompt).toContain('Click OK, then wait ten seconds before Save.')
  expect(prompt).toContain('Username: sales.author')
  expect(await readFile(join(runDir, saved.record_path), 'utf8')).toContain('Click Save.')
  expect(await readFile(join(runDir, 'execution-findings', 'index.md'), 'utf8')).toContain('Save Revenue Overview times out')
  const task = JSON.parse(await readFile(state.taskPath, 'utf8'))
  expect(task.scenarios[0].status).toBe('pending')
})

it('reconstructs only the scoped legacy failure with provenance and no invented account, URL or attempted steps', async () => {
  const { runDir, state, id } = await fixture(1)
  const resultDir = join(runDir, 'scenarios', id)
  await mkdir(resultDir, { recursive: true })
  const source = JSON.stringify({ scenario_id: id, status: 'error',
    errors: [{ message: 'Save displayed Document model load timeout.', captured_at: '2026-10-14T05:49:42Z' }],
    observations: ['Revenue Overview remained open after the Save timeout.'] })
  await writeFile(join(resultDir, 'result.json'), source)
  state.task.scenarios[0].status = 'error'
  await json(state.taskPath, state.task)
  await runExecution(state, { runDir, sessionOwnerDir: runDir }).catch((error) => error)
  const record = readExecutionFindings(runDir).records[0]
  expect(record.provenance).toMatchObject({ kind: 'reconstructed', source_path: `scenarios/${id}/result.json`,
    observation_time: '2026-10-14T05:49:42Z' })
  expect(record.provenance.source_sha256).toMatch(/^[a-f0-9]{64}$/)
  expect(record.provenance.reconstructed_at).not.toBe(record.provenance.observation_time)
  expect(record.history[0].observed_at).toBe('2026-10-14T05:49:42Z')
  expect(record.history[0].recorded_at).toBe(record.provenance.reconstructed_at)
  expect(record.context.username).toContain('Unavailable')
  expect(record.context.url).toContain('Unavailable')
  expect(record.steps).toEqual([])
  expect(record.actual).toContain('Save displayed Document model load timeout.')
  expect(await readFile(join(resultDir, 'result.json'), 'utf8')).toBe(source)
  await runExecution(state, { runDir, sessionOwnerDir: runDir }).catch((error) => error)
  expect(readExecutionFindings(runDir).records[0].history).toHaveLength(1)
})

it('holds a paused executor before selection while allowing unrelated work', async () => {
  const { runDir, state, id } = await fixture(1)
  const otherId = 'scenario-02'
  state.task.scenarios = [...state.task.scenarios, { id: otherId, title: 'Open Customer Overview',
    priority: 'P1', status: 'pending', depends_on: [], steps: [{ action: 'Open Customer Overview.' }] }]
  await json(state.taskPath, state.task)
  await writeFile(join(runDir, 'test_progress.md'), '# Test Progress — RESUME\n\n## Scenarios\n\n'
    + state.task.scenarios.map((row) => `### ${row.id} — ${row.title} (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open the report.
**Expected:** Report opens.
**Notes:** none
`).join('\n'))
  await writeFile(join(runDir, 'execution-findings'), 'storage temporarily unavailable')
  await expect(captureExecutionFinding({ runDir, finding: issue(id) })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await rm(join(runDir, 'execution-findings'))
  const outcome = await runExecution(state, { runDir, sessionOwnerDir: runDir }).catch((error) => error)
  expect(outcome.message).toBe('spawn')
  const manifest = JSON.parse(await readFile(outcome.manifestPath, 'utf8'))
  expect(manifest.requests.map((row) => row.scenario_id)).toEqual([otherId])
  expect(readExecutionFindings(runDir).failures[0].unit_id).toBe(id)
})

it('keeps an all-paused run incomplete, then resumes after the preserved observation is captured', async () => {
  const { runDir, state, id } = await fixture(1)
  await writeFile(join(runDir, 'execution-findings'), 'storage temporarily unavailable')
  await expect(captureExecutionFinding({ runDir, finding: issue(id) })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await rm(join(runDir, 'execution-findings'))
  const held = await runExecution(state, { runDir, sessionOwnerDir: runDir })
  expect(held.task.stages.execution.status).not.toBe('completed')
  await captureExecutionFinding({ runDir, finding: issue(id) })
  const resumed = await runExecution(state, { runDir, sessionOwnerDir: runDir }).catch((error) => error)
  expect(resumed.message).toBe('spawn')
  const next = JSON.parse(await readFile(resumed.manifestPath, 'utf8'))
  expect(next.requests.map((row) => row.scenario_id)).toContain(id)
  expect(readExecutionFindings(runDir).failures).toEqual([])
})

it('does not reconstruct unrelated legacy failures outside the selected normal execution scope', async () => {
  const { runDir, state, id } = await fixture(1)
  const other = { id: 'scenario-02', title: 'Open Customer Overview', status: 'error', priority: 'P1', depends_on: [] }
  state.task.scenarios = [...state.task.scenarios, other]
  state.task.flags.scenario_filter = id
  await json(state.taskPath, state.task)
  for (const unit of state.task.scenarios) {
    await mkdir(join(runDir, 'scenarios', unit.id), { recursive: true })
    await json(join(runDir, 'scenarios', unit.id, 'result.json'), { scenario_id: unit.id, status: 'error',
      errors: [{ message: `${unit.title} timed out.` }] })
  }
  await runExecution(state, { runDir, sessionOwnerDir: runDir }).catch((error) => error)
  expect(readExecutionFindings(runDir).records.filter((row) => row.category === 'issue').map((row) => row.context.unit_id)).toEqual([id])
})

it.each(['legacy execution state', 'prior unit artifacts'])('holds an %s resume when the whole findings store is unreadable despite missing start events', async (prior) => {
  const { runDir, state, id } = await fixture(1)
  const blockedBytes = 'storage temporarily unavailable — preserve these bytes'
  await writeFile(join(runDir, 'execution-findings'), blockedBytes)
  await expect(captureExecutionFinding({ runDir, finding: issue('manual-review') })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  if (prior === 'legacy execution state') state.task.stages.execution.status = 'in_progress'
  else {
    await mkdir(join(runDir, 'scenarios', id), { recursive: true })
    await json(join(runDir, 'scenarios', id, 'check_journal.json'), [])
  }
  await json(state.taskPath, state.task)
  const held = await runExecution(state, { runDir, sessionOwnerDir: runDir }).catch((error) => error)
  expect(held.message).not.toBe('spawn')
  expect(held.task?.stages.execution.status).not.toBe('completed')
  expect(await readFile(join(runDir, 'execution-findings'), 'utf8')).toBe(blockedBytes)
})
