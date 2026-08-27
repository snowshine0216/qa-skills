// skills/qa-browser-test/scripts/test/runStageInitStrategyTest.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { createStrategyTestRepoFixture } from './testHelpers.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE = join(REPO_ROOT, 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')

// What this suite needs on top of the base fixture, expressed as DATA so the
// helper can build it once into a template and hand each test a clone. It used to
// be five statements in the beforeEach — one `cp -R` of the 6.3MB scripts tree
// plus an add/commit — re-run for every test. Identical tree, identical single
// commit; only the number of times it is built changes.
const REPO_RECIPE = {
  files: [
    {
      path: 'skills/strategy-test/SKILL.md',
      content: '# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n',
    },
    { path: 'skills/strategy-test/domain-skills/bi-web/README.md', content: 'Purpose: BI Web\nRelated:\n' },
  ],
  trees: [{ from: 'skills/qa-browser-test/scripts', to: 'skills/qa-browser-test' }],
}

// An env with QA_STRATEGY_TEST_RUNS_ROOT explicitly ABSENT. Passing `undefined` as a spawn
// env value has version-dependent semantics, and a literal "undefined" runs-root would let
// the fold-in tests below pass for the wrong reason.
function envWithoutRunsRoot(repoRoot) {
  const { QA_STRATEGY_TEST_RUNS_ROOT: _absent, ...rest } = process.env
  return { ...rest, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }
}


describe('runStage init — strategy-test-run begin integration', () => {
  let repoRoot, runDir, runsRoot, qaPlanPath
  beforeEach(() => {
    ;({ repoRoot, runsRoot } = createStrategyTestRepoFixture(REPO_RECIPE))
    runDir = mkdtempSync(join(tmpdir(), 'qabt-init-rundir-'))
    qaPlanPath = join(repoRoot, 'qa_plan.md')
    // Deliberately AFTER the fixture, so qa_plan.md stays untracked exactly as it
    // was when this write sat after the suite's own `git commit`.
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

  it('writes strategy_test_run_dir to run.json and creates the runs root dir', { timeout: 45000 }, () => {
    const result = spawnResilient(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
      },
      timeout: NODE_TIMEOUT_MS,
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

  it('fails hard with a clear error when strategy-test-run begin errors', { timeout: 45000 }, () => {
    // Pre-create the runs/<run_id> dir with a file in it so begin returns RUN_DIR_EXISTS
    mkdirSync(join(runsRoot, 'TEST-INIT-1'), { recursive: true })
    writeFileSync(join(runsRoot, 'TEST-INIT-1', 'preexisting.txt'), 'x')

    const result = spawnResilient(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
      },
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
    })
    expect(result.status).not.toBe(0)
    // With --json flag, the CLI emits to stdout; runStage re-throws, so the error message
    // reaches process.stderr via the catch in pipeline/stageHandlerRun.mjs
    const combined = (result.stderr || '') + (result.stdout || '')
    expect(combined).toMatch(/strategy-test-run/)
    expect(combined).toMatch(/RUN_DIR_EXISTS/)

    // run.json should NOT have been updated with a path (init failed before persistence)
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.strategy_test_run_dir).toBe(null)
  })

  // Decision 5 of plans/2026-07-28-run-trace-qa-browser-test.md: the strategy-test run folds
  // UNDER the qa-browser-test run dir, so a run is ONE directory and "persist a backtest"
  // means copying one path. QA_STRATEGY_TEST_RUNS_ROOT (asserted above) stays the escape hatch.
  it('defaults the strategy-test run dir to <runDir>/strategy-test when no runs-root is set', { timeout: 45000 }, () => {
    const result = spawnResilient(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      // QA_STRATEGY_TEST_RUNS_ROOT deliberately absent — that is what is under test.
      env: envWithoutRunsRoot(repoRoot),
      timeout: NODE_TIMEOUT_MS,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)

    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(run.strategy_test_run_dir).toBe(join(runDir, 'strategy-test', 'TEST-INIT-1'))
    expect(existsSync(run.strategy_test_run_dir)).toBe(true)
    // Absolute, so no later stage re-resolves it against its own cwd (BCIN-8194's stranding).
    expect(isAbsolute(run.strategy_test_run_dir)).toBe(true)
    expect(run.strategy_test_run_checkout).toBe(repoRoot)
  })

  // The bug the fold-in fixes: `begin` is keyed on task.run_id — the FEATURE key — so every
  // run of one feature resolved to the same output/strategy-test/runs/<KEY>. The second run
  // then either shared the first's knowledge or died on RUN_DIR_EXISTS.
  it('gives two runs of the SAME feature two distinct strategy-test run dirs', { timeout: 85000 }, () => {
    const secondRunDir = mkdtempSync(join(tmpdir(), 'qabt-init-rundir2-'))
    try {
      const task = defaultTask('TEST-INIT-1', qaPlanPath, { library: { urls: { default: 'https://x' }, users: { default: { user: 'u', pass_env: 'P' } } } }, { headless: true })
      writeFileSync(join(secondRunDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(secondRunDir, 'run.json'), JSON.stringify(defaultRun('TEST-INIT-1')))

      const env = envWithoutRunsRoot(repoRoot)
      const first = spawnResilient(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], { env, timeout: NODE_TIMEOUT_MS, encoding: 'utf8' })
      expect(first.status).toBe(0)
      const second = spawnResilient(process.execPath, [RUNSTAGE, 'init', secondRunDir, '--qa-plan', qaPlanPath], { env, timeout: NODE_TIMEOUT_MS, encoding: 'utf8' })
      expect(second.status).toBe(0)

      const firstDir = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).strategy_test_run_dir
      const secondDir = JSON.parse(readFileSync(join(secondRunDir, 'run.json'), 'utf8')).strategy_test_run_dir
      expect(firstDir).not.toBe(secondDir)
      // Both still live — the second run did not clobber or inherit the first's knowledge.
      expect(existsSync(join(firstDir, 'run_state.json'))).toBe(true)
      expect(existsSync(join(secondDir, 'run_state.json'))).toBe(true)
    } finally {
      rmSync(secondRunDir, { recursive: true, force: true })
    }
  })

  it('runInit seeds run_usage.json with canonical shape', { timeout: 45000 }, async () => {
    const result = spawnResilient(process.execPath, [RUNSTAGE, 'init', runDir, '--qa-plan', qaPlanPath], {
      env: {
        ...process.env,
        QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
      },
      timeout: NODE_TIMEOUT_MS,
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
