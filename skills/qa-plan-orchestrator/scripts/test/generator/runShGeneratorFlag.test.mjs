import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const REPO_ROOT = repoRoot()
const RUN_SH = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator', 'scripts', 'run.sh')
const dirs = []
const FINALIZED_PLAN = [
  'Plan',
  '- Cat',
  '    - Sub',
  '        - <P1> Existing scenario A',
  '            - step one',
].join('\n')

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function runSh(args, env = {}) {
  return spawnSync('bash', [RUN_SH, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
    env: { ...process.env, ...env },
  })
}

function tempRunDir(prefix) {
  const runDir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(runDir)
  return runDir
}

function writeJson(runDir, name, value) {
  writeFileSync(join(runDir, name), `${JSON.stringify(value, null, 2)}\n`)
}

function leftoverCliEnv(runDir) {
  return {
    FQPO_RUN_DIR: runDir,
    FQPO_GENERATOR_CLI: '1',
    FQPO_GENERATOR: 'comprehensive',
  }
}

function expectUnstampedRefuse(result, runDir, beforeTask, beforeRun) {
  const combined = `${result.stdout}${result.stderr}`
  expect(result.status, combined).toBe(1)
  expect(combined).toMatch(/--generator comprehensive/)
  expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
  expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(beforeRun)
  expect(JSON.parse(beforeTask).generator).toBeUndefined()
  expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).generator).toBeUndefined()
}

describe('run.sh --generator', () => {
  it('pipeline missing value is a usage error, not an unknown option', { timeout: 70_000 }, () => {
    const result = runSh(['BCIN-1', '--generator'])
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/--generator requires a value/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/Unknown option/)
  })

  it('refine --generator comprehensive refuses an unstamped final', { timeout: 70_000 }, () => {
    const runDir = tempRunDir('fqpo-refine-generator-')
    writeFileSync(join(runDir, 'qa_plan_final.md'), FINALIZED_PLAN)
    writeJson(runDir, 'task.json', {
      feature_id: 'BCIN-REFINE-GEN',
      current_phase: 'phase_7_finalization',
    })
    writeJson(runDir, 'run.json', { run_key: 'refine-gen' })
    const beforeTask = readFileSync(join(runDir, 'task.json'), 'utf8')

    const result = runSh(
      ['--refine', 'BCIN-REFINE-GEN', '--generator', 'comprehensive'],
      { FQPO_RUN_DIR: runDir },
    )
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/Unknown option/)
    expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/--generator comprehensive/)
    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
  })

  it('refine omit infers simplified on an unstamped final', { timeout: 70_000 }, () => {
    const runDir = tempRunDir('fqpo-refine-infer-')
    writeFileSync(join(runDir, 'qa_plan_final.md'), FINALIZED_PLAN)
    writeJson(runDir, 'task.json', {
      feature_id: 'BCIN-REFINE-INFER',
      current_phase: 'phase_7_finalization',
    })
    writeJson(runDir, 'run.json', { run_key: 'refine-infer' })

    const result = runSh(
      ['--refine', 'BCIN-REFINE-INFER'],
      { FQPO_RUN_DIR: runDir },
    )
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(task.generator).toBe('simplified')
    expect(run.generator).toBe('simplified')
    expect(result.status, `${result.stdout}\n${result.stderr}`).not.toBe(0)
  })
})

describe('run.sh leftover FQPO_GENERATOR_CLI', () => {
  it('pipeline omit does not one-shot-stamp unstamped in-flight via leftover CLI', { timeout: 70_000 }, () => {
    const runDir = tempRunDir('fqpo-leftover-cli-')
    writeJson(runDir, 'task.json', {
      feature_id: 'BCIN-LEFTOVER',
      current_phase: 'phase_7_finalization',
    })
    writeJson(runDir, 'run.json', { run_key: 'leftover' })
    const beforeTask = readFileSync(join(runDir, 'task.json'), 'utf8')
    const beforeRun = readFileSync(join(runDir, 'run.json'), 'utf8')

    const result = runSh(['BCIN-LEFTOVER'], leftoverCliEnv(runDir))
    expectUnstampedRefuse(result, runDir, beforeTask, beforeRun)
  })

  it('refine omit does not one-shot-stamp comprehensive via leftover CLI env', { timeout: 70_000 }, () => {
    const runDir = tempRunDir('fqpo-refine-leftover-cli-')
    writeFileSync(join(runDir, 'qa_plan_final.md'), FINALIZED_PLAN)
    writeJson(runDir, 'task.json', {
      feature_id: 'BCIN-REFINE-LEFTOVER',
      current_phase: 'phase_7_finalization',
    })
    writeJson(runDir, 'run.json', { run_key: 'refine-leftover' })

    const result = runSh(['--refine', 'BCIN-REFINE-LEFTOVER'], leftoverCliEnv(runDir))
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(task.generator).toBe('simplified')
    expect(run.generator).toBe('simplified')
    expect(result.status, `${result.stdout}\n${result.stderr}`).not.toBe(0)
  })
})
