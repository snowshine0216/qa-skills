// skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { createStrategyTestRepoFixture, mustSpawn } from './testHelpers.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE = join(REPO_ROOT, 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')


describe('runStage init — strategy-test-run begin integration', () => {
  let repoRoot, runDir, runsRoot, qaPlanPath
  beforeEach(() => {
    ;({ repoRoot, runsRoot } = createStrategyTestRepoFixture())
    runDir = mkdtempSync(join(tmpdir(), 'qabt-init-rundir-'))
    qaPlanPath = join(repoRoot, 'qa_plan.md')
    mkdirSync(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    writeFileSync(join(repoRoot, 'skills/strategy-test/SKILL.md'),
      '# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n', 'utf8')
    writeFileSync(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'Purpose: BI Web\nRelated:\n', 'utf8')
    mkdirSync(join(repoRoot, 'skills/qa-browser-test'), { recursive: true })
    mustSpawn('cp', ['-R', join(REPO_ROOT, 'skills/qa-browser-test/scripts'), join(repoRoot, 'skills/qa-browser-test')])
    mustSpawn('git', ['add', '.'], { cwd: repoRoot })
    mustSpawn('git', ['commit', '-q', '-m', 'setup'], { cwd: repoRoot })
    writeFileSync(qaPlanPath, '# QA Plan\n\n## scenario-01\n', 'utf8')
    const task = defaultTask('TEST-INIT-1', qaPlanPath, { library: { urls: { default: 'https://x' }, users: { default: { user: 'u', pass_env: 'P' } } } }, { headless: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(defaultRun('TEST-INIT-1')))
  })
  afterEach(() => {
    rmSync(repoRoot, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
    rmSync(runsRoot, { recursive: true, force: true })
  })

  it('writes strategy_test_run_dir to run.json and creates the runs root dir', () => {
    const result = spawnSync(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
      },
      timeout: 15000,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)

    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(typeof run.strategy_test_run_dir).toBe('string')
    expect(run.strategy_test_run_dir.startsWith(runsRoot)).toBe(true)
    expect(existsSync(run.strategy_test_run_dir)).toBe(true)
    expect(existsSync(join(run.strategy_test_run_dir, 'usage_instruction.txt'))).toBe(true)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.init.status).toBe('completed')
  })

  it('fails hard with a clear error when strategy-test-run begin errors', () => {
    // Pre-create the runs/<run_id> dir with a file in it so begin returns RUN_DIR_EXISTS
    mkdirSync(join(runsRoot, 'TEST-INIT-1'), { recursive: true })
    writeFileSync(join(runsRoot, 'TEST-INIT-1', 'preexisting.txt'), 'x')

    const result = spawnSync(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
      },
      timeout: 15000,
      encoding: 'utf8',
    })
    expect(result.status).not.toBe(0)
    // With --json flag, the CLI emits to stdout; runStage re-throws, so the error message
    // reaches process.stderr via the main() catch in pipeline/stageDispatch.mjs
    const combined = (result.stderr || '') + (result.stdout || '')
    expect(combined).toMatch(/strategy-test-run/)
    expect(combined).toMatch(/RUN_DIR_EXISTS/)

    // run.json should NOT have been updated with a path (init failed before persistence)
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.strategy_test_run_dir).toBe(null)
  })

  it('runInit seeds run_usage.json with canonical shape', async () => {
    const result = spawnSync(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
      },
      timeout: 15000,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)

    const usagePath = join(runDir, 'run_usage.json')
    expect(existsSync(usagePath)).toBe(true)
    const parsed = JSON.parse(readFileSync(usagePath, 'utf8'))
    expect(parsed).toMatchObject({
      captured_keys: expect.any(Array),
      totals: expect.objectContaining({
        input_tokens: expect.any(Number),
        output_tokens: expect.any(Number),
      }),
    })
  })
})
