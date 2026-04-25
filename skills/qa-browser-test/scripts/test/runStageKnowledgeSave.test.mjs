// skills/qa-browser-test/scripts/test/runStageKnowledgeSave.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUNSTAGE = join(REPO_ROOT, 'skills/qa-browser-test/scripts/lib/runStage.mjs')
const ST_CLI = join(REPO_ROOT, 'bin', 'strategy-test-run')

function setupRepoFixture(repoRoot) {
  spawnSync('git', ['init', '-q'], { cwd: repoRoot })
  spawnSync('git', ['config', 'user.email', 't@t'], { cwd: repoRoot })
  spawnSync('git', ['config', 'user.name', 'T'], { cwd: repoRoot })
  spawnSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  mkdirSync(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  mkdirSync(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  writeFileSync(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    '# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n', 'utf8')
  writeFileSync(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'Purpose: BI Web\nRelated:\n', 'utf8')
  spawnSync('cp', ['-R', join(REPO_ROOT, 'bin'), repoRoot])
  spawnSync('cp', ['-R', join(REPO_ROOT, 'lib'), repoRoot])
  mkdirSync(join(repoRoot, 'skills/qa-browser-test'), { recursive: true })
  spawnSync('cp', ['-R', join(REPO_ROOT, 'skills/qa-browser-test/scripts'), join(repoRoot, 'skills/qa-browser-test')])
  mkdirSync(join(repoRoot, 'skills/strategy-knowledge'), { recursive: true })
  spawnSync('cp', ['-R', join(REPO_ROOT, 'skills/strategy-knowledge/scripts'), join(repoRoot, 'skills/strategy-knowledge')])
  spawnSync('git', ['add', '.'], { cwd: repoRoot })
  spawnSync('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
}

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

describe('runStage knowledge_save — finalize integration', () => {
  let repoRoot, runDir, runsRoot, stRunDir
  beforeEach(() => {
    repoRoot = mkdtempSync(join(tmpdir(), 'qabt-ks-repo-'))
    runDir = mkdtempSync(join(tmpdir(), 'qabt-ks-rundir-'))
    runsRoot = mkdtempSync(join(tmpdir(), 'qabt-ks-strruns-'))
    setupRepoFixture(repoRoot)
    // Begin a strategy-test run so finalize has something to consolidate.
    const begin = spawnSync(process.execPath, [ST_CLI, 'begin', 'TEST-KS-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json'], { encoding: 'utf8' })
    expect(begin.status).toBe(0)
    stRunDir = JSON.parse(begin.stdout).run_dir
    seedRunDir(runDir, stRunDir)
  })
  afterEach(() => {
    rmSync(repoRoot, { recursive: true, force: true })
    rmSync(runDir, { recursive: true, force: true })
    rmSync(runsRoot, { recursive: true, force: true })
  })

  it('marks knowledge_save completed and writes cost_report.json into the strategy-test run dir', () => {
    const result = spawnSync(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/runStage.mjs'), 'knowledge_save', runDir], {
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

  it('is idempotent on resume — does not re-run finalize when cost_report.json already exists', async () => {
    // First run.
    spawnSync(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    const firstMtime = statSync(join(stRunDir, 'cost_report.json')).mtimeMs

    // Reset stage to pending so the handler executes again.
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    task.stages.knowledge_save = { status: 'pending', started_at: null, completed_at: null }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))

    const second = spawnSync(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    expect(second.status).toBe(0)

    const secondMtime = statSync(join(stRunDir, 'cost_report.json')).mtimeMs
    expect(secondMtime).toBe(firstMtime)
    const updatedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(updatedTask.stages.knowledge_save.status).toBe('completed')
  })

  it('marks stage skipped with reason when finalize fails (non-fatal)', () => {
    // Tamper: corrupt run_state.json so finalizeRun throws RUN_NOT_ACTIVE.
    writeFileSync(join(stRunDir, 'run_state.json'), 'not-valid-json', 'utf8')
    const result = spawnSync(process.execPath, [join(repoRoot, 'skills/qa-browser-test/scripts/lib/runStage.mjs'), 'knowledge_save', runDir], {
      env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot }, timeout: 20000, encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.knowledge_save.status).toBe('skipped')
    expect(typeof task.stages.knowledge_save.skipped_reason).toBe('string')
  })
})
