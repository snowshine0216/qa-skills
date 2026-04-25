import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')

export function mustSpawn(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, opts)
  if (result.error) throw new Error(`${cmd} ${args.join(' ')}: ${result.error.message}`)
  if (result.signal) throw new Error(`${cmd} ${args.join(' ')} killed by ${result.signal}`)
  if (result.status !== 0) {
    const stderr = result.stderr?.toString().trim() || ''
    throw new Error(`${cmd} ${args.join(' ')} exited ${result.status}${stderr ? ': ' + stderr : ''}`)
  }
  return result
}

/**
 * Creates a minimal git repo fixture satisfying strategy-test-run begin requirements.
 * Returns { repoRoot, runsRoot } for QA_STRATEGY_TEST_REPO_ROOT / QA_STRATEGY_TEST_RUNS_ROOT.
 */
export function createStrategyTestRepoFixture() {
  const repoRoot = mkdtempSync(join(tmpdir(), 'st-repo-'))
  const runsRoot = mkdtempSync(join(tmpdir(), 'st-runs-'))
  mustSpawn('git', ['init', '-q'], { cwd: repoRoot })
  mustSpawn('git', ['config', 'user.email', 't@t'], { cwd: repoRoot })
  mustSpawn('git', ['config', 'user.name', 'T'], { cwd: repoRoot })
  mustSpawn('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  mkdirSync(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  writeFileSync(join(repoRoot, 'skills/strategy-test/SKILL.md'), '# strategy-test\n', 'utf8')
  mustSpawn('cp', ['-R', join(REPO_ROOT, 'bin'), repoRoot])
  mustSpawn('cp', ['-R', join(REPO_ROOT, 'lib'), repoRoot])
  mustSpawn('git', ['add', '.'], { cwd: repoRoot })
  mustSpawn('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
  return { repoRoot, runsRoot }
}
