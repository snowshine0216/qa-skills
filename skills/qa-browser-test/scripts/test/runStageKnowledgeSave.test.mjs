// skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { createStrategyTestRepoFixture } from './testHelpers.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// A HOOK carries its own budget (vitest.config.js hookTimeout, 30000) and
// lib/spawnTimeoutBudget.mjs models `it()` bodies ONLY, so no gate can see this.
//
// This used to be the most expensive hook in the repo: createStrategyTestRepoFixture
// issued 8 execs and this file added 4 more (cp -R of two scripts trees, git add,
// git commit) before one bounded CLI spawn — 13 children per TEST, not per file.
// The 12 exec halves are now a RECIPE (below): the helper builds them once into a
// template and every later hook pays one `cp` clone, so the per-test figure is 2.
//
// THE BUDGET DOES NOT COME DOWN WITH IT, and that is not an oversight. The FIRST
// hook of the file is still the one that builds the template, so the worst-case
// hook is nine standard 4000ms mustSpawn calls, one 12000ms template-wide git add,
// and the bounded 30000ms strategy CLI. With the gate's 5000ms setup headroom,
// that is 83000ms, so the hook declares 85000ms.
const FIXTURE_HOOK_BUDGET_MS = 85000

// See runStageInitStrategyTest.test.mjs for the shape. Two scripts trees here,
// 6.9MB together, previously re-copied and re-committed for every test.
const REPO_RECIPE = {
  files: [
    {
      path: 'skills/strategy-test/SKILL.md',
      content: '# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n',
    },
    { path: 'skills/strategy-test/domain-skills/bi-web/README.md', content: 'Purpose: BI Web\nRelated:\n' },
  ],
  trees: [
    { from: 'skills/qa-browser-test/scripts', to: 'skills/qa-browser-test' },
    { from: 'skills/strategy-knowledge/scripts', to: 'skills/strategy-knowledge' },
    { from: 'skills/strategy-object-inventory/scripts', to: 'skills/strategy-object-inventory' },
  ],
}

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE = join(REPO_ROOT, 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs')
const ST_CLI = join(REPO_ROOT, 'bin', 'strategy-test-run')

function seedRunDir(runDir, strategyTestRunDir) {
  const baseTask = defaultTask('TEST-KS-1', '/p.md', { library: { urls: { default: 'https://x' }, users: { default: { user: 'u', pass_env: 'P' } } } }, { headless: true })
  const task = {
    ...baseTask,
    status: 'in_progress',
    stages: Object.fromEntries(Object.entries(baseTask.stages).map(([k, v]) => [
      k,
      k === 'knowledge_save' || k === 'final_report'
        ? { status: 'pending', started_at: null, completed_at: null }
        : { status: 'completed', started_at: null, completed_at: null },
    ])),
  }
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('TEST-KS-1'), strategy_test_run_dir: strategyTestRunDir }))
}

const removeFixtureRoots = paths => paths
  .filter(Boolean)
  .forEach(path => rmSync(path, { recursive: true, force: true }))

describe('runStage knowledge_save — finalize integration', () => {
  let repoRoot, runDir, runsRoot, stRunDir
  beforeEach(() => {
    ;({ repoRoot, runsRoot } = createStrategyTestRepoFixture(REPO_RECIPE))
    runDir = mkdtempSync(join(tmpdir(), 'qabt-ks-rundir-'))
    // Begin a strategy-test run so finalize has something to consolidate.
    const begin = spawnResilient(process.execPath, [ST_CLI, 'begin', 'TEST-KS-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json'], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(begin.status).toBe(0)
    stRunDir = JSON.parse(begin.stdout).run_dir
    seedRunDir(runDir, stRunDir)
  }, FIXTURE_HOOK_BUDGET_MS)
  afterEach(() => {
    removeFixtureRoots([repoRoot, runDir, runsRoot])
  })

  it('removes assigned fixture roots while skipping unassigned paths', () => {
    const first = mkdtempSync(join(tmpdir(), 'qabt-ks-cleanup-first-'))
    const second = mkdtempSync(join(tmpdir(), 'qabt-ks-cleanup-second-'))
    removeFixtureRoots([first, undefined, second])
    expect(existsSync(first)).toBe(false)
    expect(existsSync(second)).toBe(false)
  })

  it('marks knowledge_save completed and writes cost_report.json into the strategy-test run dir', { timeout: 45000 }, () => {
    const result = spawnResilient(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot },
      timeout: 20000,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.knowledge_save.status).toBe('completed')
    expect(existsSync(join(stRunDir, 'cost_report.json'))).toBe(true)
    expect(existsSync(join(stRunDir, 'cost_report.md'))).toBe(true)
  })

  it('is idempotent on resume — does not re-run finalize when cost_report.json already exists', { timeout: 85000 }, async () => {
    // First run.
    spawnResilient(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    const firstMtime = statSync(join(stRunDir, 'cost_report.json')).mtimeMs

    // Reset stage to pending so the handler executes again.
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    task.stages.knowledge_save = { status: 'pending', started_at: null, completed_at: null }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

    const second = spawnResilient(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    expect(second.status).toBe(0)

    const secondMtime = statSync(join(stRunDir, 'cost_report.json')).mtimeMs
    expect(secondMtime).toBe(firstMtime)
    const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(updatedTask.stages.knowledge_save.status).toBe('completed')
  })

  it('marks stage skipped with reason when finalize fails (non-fatal)', { timeout: 45000 }, () => {
    // Tamper: corrupt run_state.json so finalizeRun throws RUN_NOT_ACTIVE.
    writeFileSync(join(stRunDir, 'run_state.json'), 'not-valid-json', 'utf8')
    const result = spawnResilient(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/pipeline/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.knowledge_save.status).toBe('skipped')
    expect(typeof task.stages.knowledge_save.skipped_reason).toBe('string')
  })
})
