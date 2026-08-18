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

describe('run.sh --generator', () => {
  it('pipeline missing value is a usage error, not an unknown option', { timeout: 70_000 }, () => {
    const result = runSh(['BCIN-1', '--generator'])
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/--generator requires a value/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/Unknown option/)
  })

  it('refine accepts --generator comprehensive and one-shot stamps an unstamped final', { timeout: 70_000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fqpo-refine-generator-'))
    dirs.push(runDir)
    writeFileSync(join(runDir, 'qa_plan_final.md'), [
      'Plan',
      '- Cat',
      '    - Sub',
      '        - <P1> Existing scenario A',
      '            - step one',
    ].join('\n'))
    writeFileSync(join(runDir, 'task.json'), `${JSON.stringify({
      feature_id: 'BCIN-REFINE-GEN',
      current_phase: 'phase_7_finalization',
    }, null, 2)}\n`)
    writeFileSync(join(runDir, 'run.json'), `${JSON.stringify({ run_key: 'refine-gen' }, null, 2)}\n`)

    const result = runSh(
      ['--refine', 'BCIN-REFINE-GEN', '--generator', 'comprehensive'],
      { FQPO_RUN_DIR: runDir },
    )
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/Unknown option/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const run = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))
    expect(task.generator).toBe('comprehensive')
    expect(run.generator).toBe('comprehensive')
    expect(result.status, `${result.stdout}\n${result.stderr}`).not.toBe(0)
  })
})
