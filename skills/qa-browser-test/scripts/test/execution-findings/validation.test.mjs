import { afterEach, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { collectExecutionFindingReport } from '../../lib/run-reporting/executionFindingReports.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { findingsForUnit, readExecutionHandoff, readExecutorHandoff } from '../../lib/execution-findings/resume.mjs'

const roots = []
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-transformed-validation-'))
  roots.push(runDir)
  return runDir
}
const finding = (overrides = {}) => ({ category: 'issue', observation_id: 'initial', title: 'Library failed to load',
  context: { unit_id: 'case-1' }, affected_cases: [{ id: 'case-1', name: 'Open Revenue Overview' }], ...overrides })
async function expectCleanStore(runDir) {
  const index = readExecutionFindings(runDir)
  expect(index.errors).toEqual([])
  expect(index.records).toEqual([])
  const rootNames = await readdir(runDir)
  expect(rootNames).not.toContain('execution-findings')
}

it('retains the actual validated run binding even when its text overlaps a short secret', async () => {
  const runDir = await fixture()
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'run-1' }))
  const saved = await captureExecutionFinding({ runDir, secrets: ['1'], finding: finding() })
  expect(saved.stored).toBe(true)
  const index = readExecutionFindings(runDir)
  expect(index.errors).toEqual([])
  expect(index.records[0].context.run_id).toBe('run-1')
  expect(index.records[0].history[0].context.run_id).toBe('run-1')
  vi.stubEnv('QBT_TEST_PASSWORD', '1')
  const report = collectExecutionFindingReport(runDir)
  expect(report.records[0].context.run_id).toBe('run-1')
  expect(report.records[0].history[0].context.run_id).toBe('run-1')
  expect(findingsForUnit(await readExecutionHandoff({ runDir }), 'case-1')).toHaveLength(1)
  await expect(captureExecutionFinding({ runDir, secrets: ['1'], finding: finding({ context: { run_id: 'forged-run', unit_id: 'case-1' } }) })).rejects.toThrow('FINDING_WRONG_RUN')
})

it('withholds only the affected case and leaves a pristine store when redaction invalidates edited-plan references', async () => {
  const runDir = await fixture()
  const ref = 'scenarios/case-1/edited-plan/shards/part/attempts/1/shot.png'
  await mkdir(join(runDir, ref, '..'), { recursive: true })
  await writeFile(join(runDir, ref), 'synthetic evidence')
  const capture = captureExecutionFinding({ runDir, secrets: ['1'], finding: finding({
    context: { unit_id: 'case-1', mode: 'edited_plan', source_shard: 'part.md', attempt: 1 }, evidence: [ref],
  }) })
  await expect(capture).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await expectCleanStore(runDir)
  await expect(readExecutorHandoff({ runDir, selected: [{ id: 'case-1' }] })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await expect(readExecutorHandoff({ runDir, selected: [{ id: 'unrelated-case' }] })).resolves.toBeDefined()
  await captureExecutionFinding({ runDir, secrets: ['1'], finding: finding({ context: { unit_id: 'unrelated-case' }, observation_id: 'unrelated',
    affected_cases: [{ id: 'unrelated-case', name: 'Open Profit Overview' }] }) })
  const index = readExecutionFindings(runDir)
  expect(index.errors).toEqual([])
  expect(index.records).toHaveLength(1)
  expect(index.records[0].affected_cases[0].name).toBe('Open Profit Overview')
})

it('does not publish transformed-invalid provenance hashes or partial indexes', async () => {
  const runDir = await fixture()
  await expect(captureExecutionFinding({ runDir, secrets: ['a'], finding: finding({ provenance: { kind: 'reconstructed',
    source_path: 'prior.json', source_sha256: 'a'.repeat(64), observation_time: 'Unknown', reconstructed_at: 'Now' } }) })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await expectCleanStore(runDir)
})

it('keeps raw unsafe references rejected before storage or failure-notice publication', async () => {
  const runDir = await fixture()
  await expect(captureExecutionFinding({ runDir, secrets: [], finding: finding({ evidence: ['../escape.png'] }) })).rejects.toThrow('FINDING_REFERENCE')
  expect(await readdir(runDir)).toEqual([])
})


it('validates the fully merged recipe before replacing a previously valid record or index', async () => {
  const runDir = await fixture()
  const ref = 'scenarios/case-one/edited-plan/shards/part/attempts/1/shot.png'
  const saved = await captureExecutionFinding({ runDir, secrets: [], finding: finding({ context: {
    unit_id: 'case-one', mode: 'edited_plan', source_shard: 'part.md', attempt: 1 }, evidence: [ref] }) })
  const paths = [saved.record_path, saved.record_path.replace('.md', '.json'), 'execution-findings/index.md', 'execution-findings/index.json']
  const before = await Promise.all(paths.map((path) => readFile(join(runDir, path), 'utf8')))
  await expect(captureExecutionFinding({ runDir, secrets: [], finding: finding({ record_id: saved.record_id, observation_id: 'retry',
    context: { unit_id: 'case-one', attempt: 2 }, evidence: [ref] }) })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  expect(await Promise.all(paths.map((path) => readFile(join(runDir, path), 'utf8')))).toEqual(before)
  const index = readExecutionFindings(runDir)
  expect(index.errors).toEqual([])
  expect(index.records[0].history).toHaveLength(1)
})
