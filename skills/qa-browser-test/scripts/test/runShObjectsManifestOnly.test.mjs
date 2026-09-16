// CI-1: --objects-manifest-only cannot reach Stage 2.7 on a fresh run
// (dependency_classification pauses first). This test plants a prepared
// unfinalized run and resumes it. Model: runShDryRun.test.mjs.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { installObjectsManifest } from '../lib/object-provisioning/objectsRepository.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-browser-test/scripts/run.sh')
const FIXTURE_DIR = new URL('./fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const scenarioBlock = (n, action, expected) => [
  `        - Scenario ${n} <P1>`, `            - ${action}`, `                - ${expected}`,
].join('\n')

const QA_PLAN = ['QA Plan — BCIN-9446', '- Reports', '    - Prompted report',
  ...Array.from({ length: 36 }, (_, i) => (i === 35
    ? scenarioBlock(36, 'Edit a filter then Save', 'Stays saved after reopen')
    : scenarioBlock(i + 1, 'Open the report', 'Grid renders'))),
].join('\n') + '\n'

const PREPARED = ['init', 'dependency_classification', 'profile_collection']

const withCompleted = (task, keys) => ({
  ...task,
  stages: Object.fromEntries(Object.entries(task.stages).map(([key, stage]) => [key,
    keys.includes(key) ? { ...stage, status: 'completed', completed_at: '2026-09-16T00:00:00.000Z' } : stage])),
})

function sandboxEnv(root) {
  return { ...process.env, QA_SKILLS_MAIN_ROOT: root, QA_LIBRARY_DEFAULT_PASS: 'p' }
}

async function seedPreparedRun(mainRoot, feature, runId) {
  const runDir = join(mainRoot, 'output', 'qa-browser-test', feature, 'runs', runId)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  const task = withCompleted(defaultTask(feature, 'plan.md', null, {}), PREPARED)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task, null, 2))
  const stDir = join(runDir, '.strategy-test-run')
  mkdirSync(stDir, { recursive: true })
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun(feature),
    strategy_test_run_dir: stDir,
    finalized_at: null,
  }))
  await installObjectsManifest(runDir, readFixture('objects_aggregate.json'), { expectedFormat: 'missing' })
  writeFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), JSON.stringify(readFixture('inventory_reuse_manifest.json')))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), QA_PLAN)
  return runDir
}

describe('run.sh --help', () => {
  it('lists --objects-manifest-only', () => {
    const result = spawnResilient('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('--objects-manifest-only')
  })
})

describe('run.sh --objects-manifest-only', () => {
  let mainRoot
  const feature = 'BCIN-S13'
  const plantedId = '20260916T000000Z-s13only01'

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qabt-objects-manifest-root-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  it('run.sh --objects-manifest-only on a prepared run exits 0 after writing test_objects_manifest.md and never creates test_progress', { timeout: 125000 }, async () => {
    const runDir = realpathSync(await seedPreparedRun(mainRoot, feature, plantedId))

    const result = spawnResilient('bash', [RUN_SH,
      '--resume', feature,
      '--objects-manifest-only',
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
    ], {
      env: sandboxEnv(mainRoot),
      timeout: 60000,
      encoding: 'utf8',
    })

    expect(result.status, result.stderr + result.stdout).toBe(0)
    expect(existsSync(join(runDir, 'test_objects_manifest.md'))).toBe(true)
    expect(existsSync(join(runDir, 'test_objects_manifest.json'))).toBe(true)
    expect(existsSync(join(runDir, 'test_objects_decisions.json'))).toBe(false)
    expect(existsSync(join(runDir, 'test_progress'))).toBe(false)
    expect(readdirSync(runDir).some((name) => name === 'test_progress')).toBe(false)
    expect(result.stdout).toContain(`Test object manifest written: ${runDir}/test_objects_manifest.md`)
  })
})
