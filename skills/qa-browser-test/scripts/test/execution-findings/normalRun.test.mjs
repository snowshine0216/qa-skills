import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { buildScenarioPrompt } from '../../lib/scenario-execution/scenarioRunner.mjs'
import { readLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { formatLiveProgress } from '../../lib/execution-control/liveProgress.mjs'

const roots = []
const entry = resolve(import.meta.dirname, '../../executionFinding.mjs')
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { force: true, recursive: true })))
function makeRun(version) {
  const runDir = mkdtempSync(join(tmpdir(), 'qbt-normal-'))
  roots.push(runDir)
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'normal-run' }))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'normal-run', scenarios: [{ id: 'save-revenue', title: 'Save Revenue Overview', status: 'running' }] }))
  if (version === 2) writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ coverage_contract_version: 2, execution_units: [{ id: 'save-revenue' }] }))
  return runDir
}

function registerExecutorCaptureAndProgressCase() {
  it.each([1, 2])('captures through the v%s executor command and exposes live progress before a result', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, (version) => {
    const runDir = makeRun(version)
    const prompt = buildScenarioPrompt({ id: 'save-revenue', title: 'Save Revenue Overview', steps: [] }, {}, '', true,
      runDir, { strategyTestRunDir: '/tmp/knowledge-run', sessionName: 'qa-t2', generation: 2, credentials: { path: '/tmp/credentials', defines: [] } })
    expect(prompt).toContain('## Execution issues — capture immediately')
    expect(prompt).toContain('before recovery and before terminal result')
    expect(prompt).toContain('executionFinding.mjs')
    expect(prompt).toContain('case-specific blocker')
    expect(prompt).toContain('intended_steps')
    expect(prompt).toContain('pending lane candidate')
    const payloadPath = join(runDir, 'observation.json')
    writeFileSync(payloadPath, JSON.stringify({ category: 'issue', observation_id: 'timeout-first',
      title: 'Save Revenue Overview timed out', context: { run_id: 'normal-run', unit_id: 'save-revenue', mode: 'normal', attempt: 2 },
      affected_cases: [{ id: 'save-revenue', name: 'Save Revenue Overview' }],
      observation: 'Save displayed Document model load timeout.', next_action: 'Dismiss Document model load timeout with OK.' }))
    const capture = spawnSync(process.execPath, [entry, 'capture', runDir, '--from-file', payloadPath], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(capture.status, capture.stderr).toBe(0)
    expect(JSON.parse(capture.stdout)).toMatchObject({ stored: true })
    const live = readLiveProgress(runDir)
    expect(live.execution_findings).toMatchObject({ index_path: 'execution-findings/index.md', unresolved: 1 })
    expect(formatLiveProgress(live)).toContain('Save Revenue Overview timed out')
    expect(formatLiveProgress(live)).toContain('Dismiss Document model load timeout with OK.')
    const read = spawnSync(process.execPath, [entry, 'read', runDir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(read.status, read.stderr).toBe(0)
    expect(JSON.parse(read.stdout).records).toHaveLength(1)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'))).scenarios[0].status).toBe('running')
  })
}

function registerConcurrentProcessEnrichmentCase() {
  it('serializes independent processes that enrich one shared issue without losing acknowledgements', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, async () => {
    const runDir = makeRun(1)
    const execute = promisify(execFile)
    const observations = Array.from({ length: 6 }, (_, index) => {
      const path = join(runDir, `observation-${index}.json`)
      writeFileSync(path, JSON.stringify({ category: 'issue', record_id: 'shared-timeout',
        observation_id: `trial-${index}`, title: 'Revenue Overview Save timeout',
        context: { unit_id: 'save-revenue', attempt: index + 1 }, observation: `Trial ${index + 1} timed out.`,
        affected_cases: [{ id: `case-${index}`, name: `Save Revenue Overview trial ${index + 1}` }] }))
      return execute(process.execPath, [entry, 'capture', runDir, '--from-file', path], { timeout: NODE_TIMEOUT_MS })
    })
    const results = await Promise.all(observations)
    expect(results.every((result) => JSON.parse(result.stdout).stored)).toBe(true)
    const state = JSON.parse((await execute(process.execPath, [entry, 'read', runDir], { timeout: NODE_TIMEOUT_MS })).stdout)
    expect(state.records).toHaveLength(1)
    expect(state.records[0].history).toHaveLength(6)
    expect(state.records[0].affected_cases).toHaveLength(6)
  })
}

function registerConfiguredSecretLoadingCase() {
  it('loads configured suffix PASS secrets from the primary root for a standalone-clone CLI', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    const runDir = makeRun(1)
    const sourceRoot = mkdtempSync(join(tmpdir(), 'qbt-primary-'))
    roots.push(sourceRoot)
    writeFileSync(join(sourceRoot, '.env'), 'QA_LIBRARY_DEFAULT_PASS=primary-secret-short\nQA_LANE_1_PASS=lane-secret-short\n')
    const payloadPath = join(runDir, 'runtime-secret-observation.json')
    writeFileSync(payloadPath, JSON.stringify({ category: 'issue', observation_id: 'runtime-secrets',
      title: 'Revenue Overview Save failure', context: { unit_id: 'save-revenue' },
      observation: 'Tool exposed primary-secret-short and lane-secret-short and web-secret-short.' }))
    const env = { ...process.env, QA_SKILLS_MAIN_ROOT: sourceRoot, QA_WEBSTATION_DEFAULT_PASS: 'web-secret-short' }
    delete env.QA_LIBRARY_DEFAULT_PASS
    delete env.QA_LANE_1_PASS
    const captured = spawnSync(process.execPath, [entry, 'capture', runDir, '--from-file', payloadPath],
      { env, cwd: process.cwd(), encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(captured.status, captured.stderr).toBe(0)
    const state = spawnSync(process.execPath, [entry, 'read', runDir], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(state.status, state.stderr).toBe(0)
    for (const secret of ['primary-secret-short', 'lane-secret-short', 'web-secret-short']) {
      expect(state.stdout).not.toContain(secret)
      expect(readFileSync(join(runDir, JSON.parse(captured.stdout).record_path), 'utf8')).not.toContain(secret)
    }
  })
}

function registerAutomaticPrimaryConfigCase() {
  it('finds the run primary checkout config without a root override or clone-local env file', () => {
    const sourceRoot = mkdtempSync(join(tmpdir(), 'qbt-primary-auto-'))
    roots.push(sourceRoot)
    mkdirSync(join(sourceRoot, '.git'))
    writeFileSync(join(sourceRoot, '.env'), 'QA_LANE_1_PASS=primary-auto-secret\n')
    const runDir = join(sourceRoot, 'output', 'qa-browser-test', 'BCIN-TEST', 'runs', 'one')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'auto-primary-run' }))
    const payload = join(runDir, 'observation.json')
    writeFileSync(payload, JSON.stringify({ category: 'issue', observation_id: 'primary-default',
      title: 'Revenue Overview Save failed', context: { unit_id: 'save-revenue' }, observation: 'Tool echoed primary-auto-secret.' }))
    const env = { ...process.env }
    delete env.QA_SKILLS_MAIN_ROOT
    delete env.QA_LANE_1_PASS
    const captured = spawnSync(process.execPath, [entry, 'capture', runDir, '--from-file', payload],
      { env, cwd: process.cwd(), encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(captured.status, captured.stderr).toBe(0)
    const markdown = readFileSync(join(runDir, JSON.parse(captured.stdout).record_path), 'utf8')
    expect(markdown).not.toContain('primary-auto-secret')
    expect(markdown).toContain('Tool echoed [REDACTED].')
  })
}

describe('fresh normal execution finding producer', () => {
  registerExecutorCaptureAndProgressCase()
  registerConcurrentProcessEnrichmentCase()
  registerConfiguredSecretLoadingCase()
  registerAutomaticPrimaryConfigCase()
})
